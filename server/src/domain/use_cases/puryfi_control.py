"""Manual PuryFi controls exposed by the extension Control Center."""

from __future__ import annotations

import structlog

from domain.automation_models import AutomationActionSchema
from domain.automations.actions import ActionContext, ActionExecutor
from domain.entities import (
    ChasterExtensionConfigSchema,
    ChasterSessionAuth,
    LockSession,
    PuryfiControlRequestSchema,
    PuryfiControlResultSchema,
    PuryfiWblistConfigurationSchema,
    PuryfiWblistResultSchema,
)
from domain.errors import PermissionDeniedError, PuryfiControlError
from domain.permissions import effective_wearer_can_control
from domain.ports import (
    ChasterGateway,
    LockSessionRepository,
    MessageQueue,
    PuryfiRegistry,
)
from domain.use_cases.session import fill_session_identity, session_response

log = structlog.get_logger(__name__)


def _can_control(role: str, session: LockSession) -> bool:
    """Return whether this Chaster role may operate PuryFi.

    The keyholder always can. A wearer needs the per-lock permission, which
    defaults to allowed for self-locks and denied when a keyholder exists.
    Unknown roles are denied.
    """
    if role == "keyholder":
        return True
    if role == "wearer":
        return effective_wearer_can_control(session)
    return False


async def _load_controllable_session(
    main_token: str,
    *,
    chaster: ChasterGateway,
    sessions: LockSessionRepository,
) -> tuple[ChasterSessionAuth, LockSession]:
    """Resolve the Chaster session and enforce the PuryFi control permission."""
    auth = await chaster.get_session_auth(main_token)
    session = await sessions.get_by_session_id(auth.session_id)

    if session is None:
        session = await sessions.get_or_create(
            auth.session_id,
            config=ChasterExtensionConfigSchema(**(auth.config or {})),
            lock_id=auth.lock_id,
            keyholder_id=auth.keyholder_id,
            wearer_id=auth.wearer_id,
        )
    else:
        await fill_session_identity(session, auth, sessions)

    if not _can_control(auth.role, session):
        raise PermissionDeniedError(
            "You are not allowed to control PuryFi for this lock"
        )

    if not session.link_token:
        raise PuryfiControlError("This lock has no PuryFi link token yet")

    return auth, session


async def _deliver_command(
    session: LockSession,
    *,
    msg_type: str,
    payload: dict[str, object],
    puryfi: PuryfiRegistry,
    queue: MessageQueue,
) -> bool:
    """Queue one PuryFi command and try to deliver it immediately.

    Returns True only when a live PuryFi client acknowledged the command.
    Otherwise it stays in the durable queue until the plugin reconnects.
    """
    link_token = session.link_token or ""
    await queue.enqueue(link_token, msg_type, payload)

    connection = puryfi.get(link_token)
    if connection is None or not connection.ready:
        return False

    if not connection.intents_granted:
        # No protected command may be sent yet, but the browser UI still needs
        # to know that this command is now blocked by missing intents.
        publish = getattr(connection, "publish_status_now", None)
        if publish is not None:
            await publish()
        return False

    try:
        return await connection.flush_queue()
    except Exception:
        log.warning(
            "puryfi.control.flush_failed",
            session_id=session.session_id,
            msg_type=msg_type,
            exc_info=True,
        )
        return False


async def control_puryfi(
    main_token: str,
    payload: PuryfiControlRequestSchema,
    *,
    chaster: ChasterGateway,
    sessions: LockSessionRepository,
    puryfi: PuryfiRegistry,
    queue: MessageQueue,
) -> PuryfiControlResultSchema:
    """Run one manual PuryFi command for the current Chaster session.

    PuryFi commands go through the same durable queue and delivery path as
    automations, so a command issued while the plugin is offline is delivered
    when it reconnects instead of being lost.
    """
    auth, session = await _load_controllable_session(
        main_token,
        chaster=chaster,
        sessions=sessions,
    )

    params: dict[str, int] = {}
    if payload.action == "lock" and payload.timer_seconds is not None:
        params["timer_seconds"] = payload.timer_seconds

    executor = ActionExecutor(
        sessions=sessions,
        chaster=chaster,
        puryfi=puryfi,
        queue=queue,
    )
    results = await executor.execute(
        [
            AutomationActionSchema(
                type=f"puryfi.{payload.action}",
                params=params,
                on_failure="stop",
            )
        ],
        ActionContext(
            session=session,
            event_id="manual-puryfi-control",
            event_type="puryfi.control",
        ),
    )

    result = results[0]
    if result.status == "failed":
        raise PuryfiControlError(
            result.error or "PuryFi rejected the command"
        )

    log.info(
        "puryfi.control",
        session_id=session.session_id,
        action=payload.action,
        status=result.status,
    )

    return PuryfiControlResultSchema(
        action=payload.action,
        status=result.status,
        session=session_response(
            session,
            auth.role,
            not auth.keyholder_id and bool(auth.wearer_id),
            puryfi,
        ),
    )


async def update_puryfi_wblist(
    main_token: str,
    payload: PuryfiWblistConfigurationSchema,
    *,
    chaster: ChasterGateway,
    sessions: LockSessionRepository,
    puryfi: PuryfiRegistry,
    queue: MessageQueue,
) -> PuryfiWblistResultSchema:
    """Replace PuryFi's complete whitelist/blacklist configuration.

    The configuration is always replaced as a whole: PuryFi stores both lists
    plus the active mode in one state object, so a partial update could drop
    entries. The command follows the same durable queue as other manual
    controls and is delivered immediately when the plugin is connected.
    """
    _, session = await _load_controllable_session(
        main_token,
        chaster=chaster,
        sessions=sessions,
    )

    delivered = await _deliver_command(
        session,
        msg_type="setState",
        payload={
            "path": "wblistConfiguration",
            "value": payload.model_dump(),
        },
        puryfi=puryfi,
        queue=queue,
    )

    status = "success" if delivered else "queued"
    log.info(
        "puryfi.wblist_updated",
        session_id=session.session_id,
        mode=payload.mode,
        whitelist_count=len(payload.whitelist),
        blacklist_count=len(payload.blacklist),
        status=status,
    )

    return PuryfiWblistResultSchema(
        status=status,
        configuration=payload,
    )
