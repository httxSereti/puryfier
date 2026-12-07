"""Puryfi WebSocket protocol constants and msgpack codec."""

from typing import Any

import msgpack

from version import __version__

manifest = {
    "name": "Puryfier",
    "version": __version__,
    "description": "Link Chaster with Puryfi",
    "author": "Sereti",
    "website": "https://paa.ge/sereti",
}

intents = [
    "readUserState",  # read the PuryFi user profile (username, support tier)
    "writeLockConfigurationState",  # lock puryfi
    "writeEnabledState",  # enable/disable puryfi
    "readMediaProcesses",  # read media processes
]

# Requested as optional permissions so the session can display PuryFi's live
# state and manage its whitelist/blacklist without making the core handshake
# depend on them.
purevision_intents = [
    "readPureVisionState",  # read the Pure Vision desktop app connection state
]
optional_intents = [
    "readEnabledState",
    "readLockConfigurationState",
    "readWBlistConfigurationState",
    "writeWBlistConfigurationState",
    *purevision_intents,
]
# Older runtimes may not know the Pure Vision intent. It is requested in its
# own batch so a rejection cannot revoke the other optional permissions.
base_optional_intents = [
    intent for intent in optional_intents if intent not in purevision_intents
]

# Every intent Puryfier can request, in a stable order for the UI.
all_intents = list(dict.fromkeys([*intents, *optional_intents]))

# PuryFi's runtime maps a state path to the read/write intent it requires.
# Keep this in sync with the SDK state access table.
STATE_READ_INTENTS = {
    "enabled": "readEnabledState",
    "lockConfiguration": "readLockConfigurationState",
    "wblistConfiguration": "readWBlistConfigurationState",
    "user": "readUserState",
    "purevision": "readPureVisionState",
}
STATE_WRITE_INTENTS = {
    "enabled": "writeEnabledState",
    "lockConfiguration": "writeLockConfigurationState",
    "wblistConfiguration": "writeWBlistConfigurationState",
}
STATE_MESSAGES = frozenset({"getState", "setState", "subscribeToState", "unsubscribeFromState"})
MESSAGE_INTENTS = {
    "subscribeToStaticMediaScans": ("readMediaProcesses",),
    "unsubscribeFromStaticMediaScans": ("readMediaProcesses",),
    "subscribeToMediaCensorHooks": ("requestMediaCensorHooks",),
    "unsubscribeFromMediaCensorHooks": ("requestMediaCensorHooks",),
    "scanStaticMedia": ("requestMediaProcesses",),
    "censorStaticMedia": ("requestMediaProcesses",),
    "enterLockPassword": ("writeLockConfigurationState",),
    "enterLockEmergencyServerToken": ("writeLockConfigurationState",),
}


def _intent_for_path(path: object, intents_by_prefix: dict[str, str]) -> str | None:
    if not isinstance(path, str):
        return None
    for prefix, intent in intents_by_prefix.items():
        if path == prefix or path.startswith(f"{prefix}."):
            return intent
    return None


def required_intents_for_message(
    msg_type: str, payload: dict[str, Any]
) -> tuple[str, ...]:
    """Return the intents PuryFi requires for one outgoing message.

    This mirrors the checks in the PuryFi runtime so Puryfier can explain which
    queued command is blocked instead of only seeing an opaque error.
    """
    if msg_type in STATE_MESSAGES:
        path = payload.get("path")
        mapping = (
            STATE_WRITE_INTENTS if msg_type == "setState" else STATE_READ_INTENTS
        )
        intent = _intent_for_path(path, mapping)
        return (intent,) if intent else ()
    return MESSAGE_INTENTS.get(msg_type, ())


def encode(message: dict[str, Any]) -> bytes:
    packed = msgpack.packb(message)
    if not isinstance(packed, bytes):
        raise TypeError("msgpack returned a non-bytes payload")
    return packed


def decode(data: bytes) -> dict[str, Any]:
    return msgpack.unpackb(data)
