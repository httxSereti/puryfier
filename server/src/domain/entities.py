"""Domain entities and value objects.

This module is deliberately framework-free: no FastAPI, Beanie, msgpack or
database imports. The API, persistence and realtime layers may depend on these
types, but the reverse must never happen.
"""

from dataclasses import dataclass, field
from datetime import datetime
from enum import IntEnum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class PuryfiObjectLabel(IntEnum):
    Tummy = 0
    TummyCovered = 1
    Buttocks = 2
    ButtocksCovered = 3
    FemaleBreast = 4
    FemaleBreastCovered = 5
    FemaleGenitals = 6
    FemaleGenitalsCovered = 7
    MaleGenitalsCovered = 8
    MaleGenitals = 9
    MaleBreast = 10
    MaleBreastCovered = 11
    FemaleFace = 12
    MaleFace = 13
    FootCovered = 14
    Foot = 15
    ArmpitCovered = 16
    Armpit = 17
    AnusCovered = 18
    Anus = 19
    Eye = 20
    Mouth = 21
    NippleCovered = 22
    Nipple = 23
    HandCovered = 24
    Hand = 25
    Silhouette = 26

    @classmethod
    def get_name(cls, value: int) -> str | None:
        try:
            return cls(value).name
        except ValueError:
            return None


class CensorPicsConfigSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    limit_count: int = Field(default=100, ge=1, le=10_000)
    added_duration: int = Field(default=600, ge=1, le=604_800)
    enabled: bool = False


class PuryfiSupportTierSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    level: int | None = None
    name: str | None = None


class PuryfiPureVisionStateSchema(BaseModel):
    """Live connection state of the Pure Vision desktop application."""

    model_config = ConfigDict(from_attributes=True)

    # PuryFi exposes its internal connection enum: 0 = open (connected),
    # 1 = opening, 2 = closed.
    connected: int


class AutomationPermissionsSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    # When true, the wearer may create and manage their own automations for
    # this lock. The keyholder always manages their own rules.
    wearer_can_manage: bool = False


class PuryfiPermissionsSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    # When true, the wearer may control Puryfi (enable, disable, lock or
    # unlock it) for this lock. ``None`` means the creator did not choose:
    # self-locks default to true, shared locks to false. The choice is frozen
    # once the session exists.
    wearer_can_control: bool | None = None


class SessionPermissionsUpdateSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    automation_permissions: AutomationPermissionsSchema
    puryfi_permissions: PuryfiPermissionsSchema


class ChasterExtensionConfigSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    lock_on_freeze: bool = False
    unlock_on_unfreeze: bool = False

    censorPicsConfig: CensorPicsConfigSchema = Field(
        default_factory=CensorPicsConfigSchema
    )

    automation_permissions: AutomationPermissionsSchema = Field(
        default_factory=AutomationPermissionsSchema
    )

    puryfi_permissions: PuryfiPermissionsSchema = Field(
        default_factory=PuryfiPermissionsSchema
    )

    # Best-effort backup shown by the Chaster extension configuration page.
    # MongoDB remains the source of truth for execution.
    automations_snapshot: list[dict[str, Any]] = Field(default_factory=list)
    automations_snapshot_version: int = 0
    automations_snapshot_hash: str | None = None


class ChasterExtensionConfigurationSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    role: str

    # Puryfi connection status
    is_online: bool = False
    has_linked_plugin: bool = False
    puryfi_version: str | None = None
    puryfi_username: str | None = None
    puryfi_support_tier: PuryfiSupportTierSchema | None = None
    link_token: str | None = None

    # Chaster extension configuration
    has_session: bool = False
    is_self_lock: bool = False
    automation_mode: bool = False
    config: ChasterExtensionConfigSchema | None = None


class ChasterExtensionSessionSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str

    # Chaster session information
    role: str

    # Puryfi connection status
    is_online: bool = False
    has_linked_plugin: bool = False
    puryfi_version: str | None = None
    puryfi_username: str | None = None
    puryfi_support_tier: PuryfiSupportTierSchema | None = None
    link_token: str | None = None

    # Lock configuration
    is_self_lock: bool = False
    automation_mode: bool = False
    effective_wearer_can_control: bool = False
    config: ChasterExtensionConfigSchema | None = None

    # Emergency Puryfi lock password.
    # Cleartext only for the keyholder; null for every other role or if unset.
    lock_password: str | None = None


class PuryfiWblistEntrySchema(BaseModel):
    """One whitelist or blacklist entry configured in PuryFi."""

    model_config = ConfigDict(from_attributes=True)

    mode: Literal["text", "regex"]
    # PuryFi rejects empty blacklist values and caps entries at 1000 chars.
    value: str = Field(min_length=1, max_length=1000)


class PuryfiWblistConfigurationSchema(BaseModel):
    """PuryFi's complete whitelist/blacklist configuration."""

    model_config = ConfigDict(from_attributes=True)

    mode: Literal["whitelist", "blacklist"]
    whitelist: list[PuryfiWblistEntrySchema] = Field(max_length=1000)
    blacklist: list[PuryfiWblistEntrySchema] = Field(max_length=1000)


class PuryfiWblistResultSchema(BaseModel):
    """Outcome of a manual whitelist/blacklist update."""

    model_config = ConfigDict(from_attributes=True)

    # ``success`` means PuryFi acknowledged the command, ``queued`` means it
    # was stored until the plugin reconnects.
    status: Literal["success", "queued"]
    configuration: PuryfiWblistConfigurationSchema


class PuryfiControlRequestSchema(BaseModel):
    """One manual PuryFi command sent from the extension Control Center."""

    model_config = ConfigDict(from_attributes=True)

    action: Literal["enable", "disable", "lock", "unlock"]
    # Optional lock timer. ``None`` keeps PuryFi locked until it is unlocked.
    timer_seconds: int | None = Field(default=None, ge=1, le=2_592_000)


class PuryfiControlResultSchema(BaseModel):
    """Outcome of a manual PuryFi command and the refreshed session state."""

    model_config = ConfigDict(from_attributes=True)

    action: Literal["enable", "disable", "lock", "unlock"]
    # ``success`` means PuryFi acknowledged the command, ``queued`` means it
    # was stored until the plugin reconnects.
    status: Literal["success", "queued"]
    session: ChasterExtensionSessionSchema


@dataclass(slots=True)
class LockSession:
    """A Chaster lock session linked (or linkable) to a Puryfi plugin."""

    session_id: str
    config: ChasterExtensionConfigSchema
    id: str | None = None
    lock_id: str | None = None
    link_token: str | None = None
    has_linked_plugin: bool = False
    keyholder_id: str | None = None
    wearer_id: str | None = None
    puryfi_username: str | None = None
    puryfi_support_tier: PuryfiSupportTierSchema | None = None
    # Last PuryFi enabled/lock state reported by the plugin. Persisted so a
    # reconnect can still detect an enable/lock transition that happened while
    # the socket was down or while the server was restarting.
    puryfi_enabled: bool | None = None
    puryfi_has_lock: bool | None = None
    seen_censored_objects: int = 0
    lock_password: str | None = None
    automation_mode: bool = False
    # Last Chaster freeze state reported by a webhook. Needed by PuryFi events
    # such as a disconnect or a manual disable, which must be compared with
    # the expected lock state.
    chaster_frozen: bool = False


@dataclass(slots=True)
class QueuedCommand:
    """One durable outbound command waiting for a Puryfi connection."""

    id: str
    link_token: str
    msg_type: str
    payload: dict[str, Any] = field(default_factory=dict)
    created_at: datetime | None = None


@dataclass(slots=True)
class ChasterSessionAuth:
    """Parsed payload of Chaster's session-auth endpoint."""

    role: str
    session_id: str
    lock_id: str | None = None
    keyholder_id: str | None = None
    wearer_id: str | None = None
    config: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class ChasterConfiguration:
    """Parsed payload of Chaster's extension-configuration endpoint."""

    role: str
    session_id: str | None = None
    config: dict[str, Any] = field(default_factory=dict)
