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


def encode(message: dict[str, Any]) -> bytes:
    packed = msgpack.packb(message)
    if not isinstance(packed, bytes):
        raise TypeError("msgpack returned a non-bytes payload")
    return packed


def decode(data: bytes) -> dict[str, Any]:
    return msgpack.unpackb(data)
