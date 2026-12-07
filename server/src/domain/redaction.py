"""Pure, framework-free redaction helpers used by the domain layer."""

import hashlib
from typing import Any

# Queue payloads are sent verbatim to PuryFi, so they can contain the emergency
# lock password or an emergency server token. Never expose those values through
# read-only views or realtime status frames.
SENSITIVE_QUEUE_KEYS = frozenset(
    {"secret", "password", "emergencyServerToken", "emergencyClientToken"}
)


def token_fingerprint(token: str | None) -> str:
    """Return a stable, non-reversible identifier for a secret token."""
    if not token:
        return "<none>"
    digest = hashlib.sha256(token.encode("utf-8")).hexdigest()[:12]
    return f"<token:{digest}>"


def redact_queue_payload(value: Any) -> Any:
    """Recursively mask secrets without changing the command structure."""
    if isinstance(value, dict):
        return {
            key: (
                "***"
                if key in SENSITIVE_QUEUE_KEYS
                else redact_queue_payload(item)
            )
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [redact_queue_payload(item) for item in value]
    return value
