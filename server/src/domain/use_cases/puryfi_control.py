"""Manual PuryFi controls exposed by the extension Control Center."""

from __future__ import annotations

import structlog

from domain.automation_models import AutomationActionSchema
from domain.automations.actions import ActionContext, ActionExecutor
from domain.entities import (
    ChasterExtensionConfigSchema,
    LockSession,
    PuryfiControlRequestSchema,
    PuryfiControlResultSchema,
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
