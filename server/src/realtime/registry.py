"""In-process registry of live Puryfi plugin connections."""

import asyncio
from typing import Any, Self, cast

from domain.entities import ChasterExtensionConfigSchema, LockSession
from infra.logging import get_logger
from infra.redaction import token_fingerprint
from realtime.connection import Connection
from realtime.watchers import watchers

log = get_logger(__name__)


class ConnectionManager:
    _instance: "ConnectionManager | None" = None
    _connections: dict[str, Connection]
    _locks: dict[str, asyncio.Lock]

    def __new__(cls) -> Self:
        instance = cls._instance
        if instance is None:
            instance = super().__new__(cls)
            instance._connections = {}
            instance._locks = {}
            cls._instance = instance
        return cast(Self, instance)

    def _lock_for(self, user_link_token: str) -> asyncio.Lock:
        return self._locks.setdefault(user_link_token, asyncio.Lock())

    @property
    def connections(self) -> list[Connection]:
        return list(self._connections.values())

    async def add(self, connection: Connection, user_link_token: str) -> None:
        """Register a connection, replacing and closing any previous one."""
        # The connection publishes status changes through this registry, which
        # removes the old import cycle between Connection and ConnectionManager.
        set_publisher = getattr(connection, "set_status_publisher", None)
        if set_publisher is not None:
            set_publisher(self.publish_status)

        async with self._lock_for(user_link_token):
            previous = self._connections.get(user_link_token)
            self._connections[user_link_token] = connection

        if previous is None or previous is connection:
            return

        # A new socket for the same token must win: the old one could still
        # process scans or receive RPC responses. Replace it explicitly.
        log.info(
            "connection.replaced",
            link_token=token_fingerprint(user_link_token),
        )
        await self.publish_status(connection)
        await previous.close(code=4001)

    async def remove(
        self, user_link_token: str, connection: Connection | None = None
    ) -> None:
        async with self._lock_for(user_link_token):
            current = self._connections.get(user_link_token)
            if current is None:
                return

            # Only the connection that is still registered may take itself
            # down: a replacement may already own the slot.
            if connection is not None and current is not connection:
                return

            self._connections.pop(user_link_token, None)

        await self.publish_status(connection or current)

    def get_by_user_link_token(self, user_link_token: str) -> Connection | None:
        return self._connections.get(user_link_token)

    # Domain-friendly alias matching the PuryfiRegistry port.
    def get(self, user_link_token: str) -> Connection | None:
        return self.get_by_user_link_token(user_link_token)

    def is_online(self, user_link_token: str) -> bool:
        """A connection is online only once it completed the `ready` handshake."""
        connection = self._connections.get(user_link_token)
        return connection is not None and connection.ready

    def get_version(self, user_link_token: str) -> str | None:
        """PuryFi version advertised during a completed handshake, if any."""
        connection = self._connections.get(user_link_token)
        if connection is None or not connection.ready:
            return None
        return connection.puryfi_version

    async def close_by_user_link_token(
        self, user_link_token: str, code: int = 1000
    ) -> bool:
        """Revoke a plugin connection and tell watchers it is offline."""
        async with self._lock_for(user_link_token):
            connection = self._connections.pop(user_link_token, None)

        if connection is None:
            return False

        # Publish before closing the watchers: the session lifecycle handler
        # closes them right afterwards.
        await self.publish_status(connection)
        await connection.close(code=code)
        return True

    async def status_for_lock_config(
        self, lock_config: LockSession
    ) -> dict[str, Any]:
        """Current Puryfi link status, shaped for the extension UI sockets."""
        link_token = lock_config.link_token or ""
        support_tier = getattr(lock_config, "puryfi_support_tier", None)
        connection = self._connections.get(link_token)
        payload = {
            "type": "status",
            "is_online": self.is_online(link_token),
            "has_linked_plugin": lock_config.has_linked_plugin,
            "puryfi_version": self.get_version(link_token),
            "puryfi_username": getattr(lock_config, "puryfi_username", None),
            "puryfi_support_tier": (
                support_tier.model_dump()
                if hasattr(support_tier, "model_dump")
                else support_tier
            ),
        }

        if connection is not None:
            enabled = getattr(connection, "puryfi_enabled", None)
            has_lock = getattr(connection, "puryfi_has_lock", None)
            if enabled is not None:
                payload["puryfi_enabled"] = enabled
            if has_lock is not None:
                payload["puryfi_has_lock"] = has_lock
            wblist = getattr(connection, "puryfi_wblist", None)
            if wblist is not None:
                payload["puryfi_wblist"] = wblist
            purevision = getattr(connection, "puryfi_purevision", None)
            if purevision is not None:
                payload["puryfi_purevision"] = (
                    purevision.model_dump()
                    if hasattr(purevision, "model_dump")
                    else purevision
                )

            if getattr(connection, "ready", False) and getattr(
                connection, "intents_known", False
            ):
                missing = getattr(connection, "missing_intents", [])
                if missing:
                    payload["missing_intents"] = list(missing)
                pending = getattr(connection, "pending_intents", set())
                if pending:
                    payload["pending_intents"] = sorted(pending)
                blocked_actions = getattr(connection, "blocked_actions", None)
                if blocked_actions is not None:
                    blocked = await blocked_actions()
                    if blocked:
                        payload["blocked_actions"] = blocked

        return payload

    # Domain-friendly alias.
    async def status_for_session(self, session: LockSession) -> dict[str, Any]:
        return await self.status_for_lock_config(session)

    async def publish_status(self, connection: Connection) -> None:
        """Push the current status to every browser watching this session."""
        lock_config = getattr(connection, "session", None) or getattr(
            connection, "user_lock_config", None
        )
        if lock_config is None:
            return

        session_id = lock_config.session_id
        if not session_id:
            return

        await watchers.broadcast(
            session_id,
            await self.status_for_lock_config(lock_config),
        )

    async def update_cached_config(
        self, user_link_token: str, config: ChasterExtensionConfigSchema
    ) -> None:
        """Update the in-memory config of a live connection.

        This does not push anything to the Puryfi client: it only refreshes
        what the server-side handlers see for this connection.
        """
        connection = self.get_by_user_link_token(user_link_token)
        if connection:
            await connection.update_configuration(config)


manager = ConnectionManager()
