"""Automation rules: triggers, conditions, actions and API schemas.

Automations are deliberately declarative. They are stored as data, validated
at the API boundary, compiled by the rule engine, and executed by the action
executor. No user-provided code is ever executed.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from domain.entities import (
    PuryfiObjectLabel,
    PuryfiWblistConfigurationSchema,
)

AUTOMATION_SCHEMA_VERSION = 1

EVENT_CHASTER_SESSION_JOINED = "chaster.session.joined"
EVENT_CHASTER_SESSION_LEFT = "chaster.session.left"
EVENT_CHASTER_LOCK_FROZEN = "chaster.lock.frozen"
EVENT_CHASTER_LOCK_UNFROZEN = "chaster.lock.unfrozen"
EVENT_CHASTER_SESSION_DELETED = "chaster.session.deleted"
EVENT_PURYFI_MEDIA_SCAN = "puryfi.media.scan"
EVENT_PURYFI_CONNECTION_READY = "puryfi.connection.ready"
EVENT_PURYFI_CONNECTION_DISCONNECTED = "puryfi.connection.disconnected"
EVENT_PURYFI_ENABLED = "puryfi.enabled"
EVENT_PURYFI_DISABLED = "puryfi.disabled"
EVENT_PURYFI_LOCKED = "puryfi.locked"
EVENT_PURYFI_UNLOCKED = "puryfi.unlocked"

SUPPORTED_EVENTS = (
    EVENT_CHASTER_SESSION_JOINED,
    EVENT_CHASTER_SESSION_LEFT,
    EVENT_CHASTER_LOCK_FROZEN,
    EVENT_CHASTER_LOCK_UNFROZEN,
    EVENT_PURYFI_MEDIA_SCAN,
    EVENT_PURYFI_CONNECTION_READY,
    EVENT_PURYFI_CONNECTION_DISCONNECTED,
    EVENT_PURYFI_ENABLED,
    EVENT_PURYFI_DISABLED,
    EVENT_PURYFI_LOCKED,
    EVENT_PURYFI_UNLOCKED,
)

EVENT_LABELS = {
    EVENT_CHASTER_SESSION_JOINED: "Chaster session joined",
    EVENT_CHASTER_SESSION_LEFT: "Chaster session left",
    EVENT_CHASTER_LOCK_FROZEN: "Chaster lock frozen",
    EVENT_CHASTER_LOCK_UNFROZEN: "Chaster lock unfrozen",
    EVENT_CHASTER_SESSION_DELETED: "Chaster session deleted",
    EVENT_PURYFI_MEDIA_SCAN: "Image analysed by PuryFi",
    EVENT_PURYFI_CONNECTION_READY: "PuryFi connected",
    EVENT_PURYFI_CONNECTION_DISCONNECTED: "PuryFi disconnected",
    EVENT_PURYFI_ENABLED: "PuryFi enabled",
    EVENT_PURYFI_DISABLED: "PuryFi disabled",
    EVENT_PURYFI_LOCKED: "PuryFi locked",
    EVENT_PURYFI_UNLOCKED: "PuryFi unlocked",
}

# Intents without which Puryfier cannot enforce the lock anymore. They are the
# meaningful subset of the plugin permissions for lock control (enable/disable
# and lock configuration).
PURYFI_LOCK_INTENTS = (
    "writeLockConfigurationState",
    "writeEnabledState",
)

# Human-readable names for the SDK labels. The canonical value stored in a
# condition is the PuryfiObjectLabel member name (for example "Eye").
LABEL_DISPLAY_NAMES: dict[str, str] = {
    "Tummy": "Belly",
    "TummyCovered": "Belly (covered)",
    "Buttocks": "Buttocks",
    "ButtocksCovered": "Buttocks (covered)",
    "FemaleBreast": "Breasts",
    "FemaleBreastCovered": "Breasts (covered)",
    "FemaleGenitals": "Female genitals",
    "FemaleGenitalsCovered": "Female genitals (covered)",
    "MaleGenitalsCovered": "Male genitals (covered)",
    "MaleGenitals": "Male genitals",
    "MaleBreast": "Male chest",
    "MaleBreastCovered": "Male chest (covered)",
    "FemaleFace": "Female face",
    "MaleFace": "Male face",
    "FootCovered": "Feet (covered)",
    "Foot": "Feet",
    "ArmpitCovered": "Armpits (covered)",
    "Armpit": "Armpits",
    "AnusCovered": "Anus (covered)",
    "Anus": "Anus",
    "Eye": "Eyes",
    "Mouth": "Mouth",
    "NippleCovered": "Nipples (covered)",
    "Nipple": "Nipples",
    "HandCovered": "Hands (covered)",
    "Hand": "Hands",
    "Silhouette": "Silhouette",
}

# Labels that the legacy "censored media" feature considers censorable.
LEGACY_CENSORABLE_LABELS = (
    "Buttocks",
    "FemaleBreast",
    "FemaleGenitals",
    "MaleGenitals",
    "Anus",
    "Nipple",
)

CONDITION_FIELDS = (
    "labels",
    "score",
    "object_count",
    "chaster_frozen",
    "puryfi_enabled",
    "puryfi_has_lock",
)

CONDITION_OPERATORS = (
    "contains_all",
    "contains_any",
    "not_contains",
    "gte",
    "lte",
    "eq",
    "neq",
)

ACTION_TYPES = (
    "puryfi.enable",
    "puryfi.disable",
    "puryfi.lock",
    "puryfi.unlock",
    "puryfi.set_lock",
    "puryfi.enter_emergency_token",
    "puryfi.set_wblist",
    "puryfi.set_wblist_mode",
    "chaster.add_time",
    "chaster.remove_time",
    "chaster.freeze",
    "chaster.unfreeze",
    "chaster.toggle_freeze",
    "chaster.pillory",
    "chaster.set_timer_visibility",
    "chaster.log",
)


class AutomationConditionSchema(BaseModel):
    """One condition evaluated against a normalized event payload."""

    model_config = ConfigDict(extra="forbid")

    field: str
    op: str
    value: Any = None

    @model_validator(mode="after")
    def _validate_field_and_operator(self) -> AutomationConditionSchema:
        if self.field not in CONDITION_FIELDS:
            raise ValueError(f"Unsupported condition field: {self.field}")
        if self.op not in CONDITION_OPERATORS:
            raise ValueError(f"Unsupported condition operator: {self.op}")
        return self


class AutomationTriggerSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    event: str
    conditions: list[AutomationConditionSchema] = Field(default_factory=list)
    # Baseline confidence for media rules. A rule can still add a stricter
    # `score` condition for advanced use cases.
    min_score: float = Field(default=0.5, ge=0.0, le=1.0)
    count: int = Field(default=1, ge=1, le=10_000)
    window_seconds: int = Field(default=0, ge=0, le=86_400)
    count_mode: Literal["images", "objects"] = "images"

    @model_validator(mode="after")
    def _validate_event(self) -> AutomationTriggerSchema:
        if self.event not in EVENT_LABELS:
            raise ValueError(f"Unsupported event: {self.event}")
        return self


class AutomationActionSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str
    params: dict[str, Any] = Field(default_factory=dict)
    on_failure: Literal["stop", "continue"] = "stop"

    @model_validator(mode="after")
    def _validate_action(self) -> AutomationActionSchema:
        if self.type not in ACTION_TYPES:
            raise ValueError(f"Unsupported action: {self.type}")

        if self.type in {"chaster.add_time", "chaster.remove_time"}:
            seconds = self.params.get("seconds")
            if (
                isinstance(seconds, bool)
                or not isinstance(seconds, int)
                or seconds <= 0
                or seconds > 604_800
            ):
                raise ValueError(
                    f"{self.type} requires an integer seconds value "
                    "between 1 and 604800"
                )
        elif self.type == "chaster.pillory":
            duration = self.params.get("duration")
            if (
                isinstance(duration, bool)
                or not isinstance(duration, int)
                or duration <= 0
                or duration > 604_800
            ):
                raise ValueError(
                    "chaster.pillory requires an integer duration value "
                    "between 1 and 604800"
                )
            reason = self.params.get("reason")
            if reason is not None and not isinstance(reason, str):
                raise ValueError("chaster.pillory reason must be a string")
        elif self.type == "chaster.set_timer_visibility":
            display = self.params.get("display_remaining_time")
            if not isinstance(display, bool):
                raise ValueError(
                    "chaster.set_timer_visibility requires a boolean "
                    "display_remaining_time value"
                )
        elif self.type == "chaster.log":
            title = self.params.get("title")
            if not isinstance(title, str) or not title.strip():
                raise ValueError("chaster.log requires a non-empty title")
        elif self.type == "puryfi.set_lock":
            password = self.params.get("password")
            if not isinstance(password, str) or not password:
                raise ValueError("puryfi.set_lock requires a password")
        elif self.type == "puryfi.enter_emergency_token":
            token = self.params.get("token")
            if not isinstance(token, str) or not token:
                raise ValueError(
                    "puryfi.enter_emergency_token requires a token"
                )
        elif self.type == "puryfi.set_wblist":
            try:
                PuryfiWblistConfigurationSchema.model_validate(self.params)
            except ValueError as exc:
                raise ValueError(
                    "puryfi.set_wblist requires a valid whitelist/blacklist "
                    "configuration"
                ) from exc
        elif self.type == "puryfi.set_wblist_mode":
            if self.params.get("mode") not in {"whitelist", "blacklist"}:
                raise ValueError(
                    "puryfi.set_wblist_mode requires mode to be "
                    "'whitelist' or 'blacklist'"
                )
        return self


class AutomationLimitsSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cooldown_seconds: int = Field(default=0, ge=0, le=604_800)
    max_per_day: int = Field(default=0, ge=0, le=1_000)


class AutomationCreateSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    enabled: bool = True
    priority: int = Field(default=100, ge=0, le=10_000)
    trigger: AutomationTriggerSchema
    actions: list[AutomationActionSchema] = Field(min_length=1, max_length=10)
    limits: AutomationLimitsSchema = Field(default_factory=AutomationLimitsSchema)


class AutomationUpdateSchema(BaseModel):
    """Partial update. A non-owner keyholder may only change ``enabled``."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=120)
    enabled: bool | None = None
    priority: int | None = Field(default=None, ge=0, le=10_000)
    trigger: AutomationTriggerSchema | None = None
    actions: list[AutomationActionSchema] | None = Field(
        default=None, min_length=1, max_length=10
    )
    limits: AutomationLimitsSchema | None = None


class AutomationDuplicateSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_session_id: str = Field(min_length=1, max_length=200)
    name: str | None = Field(default=None, min_length=1, max_length=120)


class AutomationActionParamCatalogSchema(BaseModel):
    key: str
    label: str
    type: Literal["number", "text", "boolean", "json"]
    required: bool = False
    default: Any = None
    min: int | None = None
    max: int | None = None
    help: str | None = None


class AutomationActionCatalogSchema(BaseModel):
    type: str
    label: str
    description: str
    params: list[AutomationActionParamCatalogSchema] = Field(default_factory=list)


class AutomationEventCatalogSchema(BaseModel):
    type: str
    label: str
    description: str
    supports_count: bool = False


class AutomationLabelCatalogSchema(BaseModel):
    value: str
    label: str
    censorable: bool = False


class AutomationCatalogSchema(BaseModel):
    events: list[AutomationEventCatalogSchema]
    actions: list[AutomationActionCatalogSchema]
    labels: list[AutomationLabelCatalogSchema]


class AutomationSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    session_id: str
    lock_id: str | None = None
    lock_label: str | None = None
    owner_id: str
    owner_role: str
    name: str
    status: str = "active"
    enabled: bool = True
    priority: int = 100
    trigger: AutomationTriggerSchema
    actions: list[AutomationActionSchema]
    limits: AutomationLimitsSchema
    source_automation_id: str | None = None
    disabled_by: str | None = None
    disabled_by_role: str | None = None
    disabled_at: datetime | None = None
    archived_at: datetime | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None

    # UI permissions, computed for the requesting actor.
    is_owner: bool = False
    can_edit: bool = False
    can_delete: bool = False
    can_disable: bool = False


class AutomationTargetSchema(BaseModel):
    session_id: str
    lock_id: str | None = None
    lock_label: str | None = None
    role: str


class AutomationExecutionSchema(BaseModel):
    id: str
    session_id: str
    automation_id: str
    automation_name: str | None = None
    event_id: str
    event_type: str
    status: str
    actions: list[dict[str, Any]] = Field(default_factory=list)
    error: str | None = None
    started_at: datetime | None = None
    finished_at: datetime | None = None


class QueuedActionSchema(BaseModel):
    """One durable PuryFi command still waiting for delivery."""

    id: str
    msg_type: str
    payload: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime | None = None


class AutomationActivitySchema(BaseModel):
    """Executed automation actions plus the current outbound queue."""

    session_id: str
    role: str
    executions: list[AutomationExecutionSchema] = Field(default_factory=list)
    queued_actions: list[QueuedActionSchema] = Field(default_factory=list)
    total_executions: int = 0


class AutomationListSchema(BaseModel):
    session_id: str | None = None
    role: str
    owner_id: str | None = None
    automation_mode: bool = False
    wearer_can_manage: bool = False
    effective_wearer_can_manage: bool = False
    automations: list[AutomationSchema] = Field(default_factory=list)
    archived_automations: list[AutomationSchema] = Field(default_factory=list)
    targets: list[AutomationTargetSchema] = Field(default_factory=list)
    executions: list[AutomationExecutionSchema] = Field(default_factory=list)


def label_catalog() -> list[AutomationLabelCatalogSchema]:
    censorable = set(LEGACY_CENSORABLE_LABELS)
    return [
        AutomationLabelCatalogSchema(
            value=label.name,
            label=LABEL_DISPLAY_NAMES.get(label.name, label.name),
            censorable=label.name in censorable,
        )
        for label in PuryfiObjectLabel
    ]


def automation_catalog() -> AutomationCatalogSchema:
    return AutomationCatalogSchema(
        events=[
            AutomationEventCatalogSchema(
                type=EVENT_CHASTER_SESSION_JOINED,
                label="Chaster session joined",
                description=(
                    "Runs when the extension session is created for a lock, "
                    "for example when the user joins the lock."
                ),
            ),
            AutomationEventCatalogSchema(
                type=EVENT_CHASTER_SESSION_LEFT,
                label="Chaster session left",
                description=(
                    "Runs when the extension session is deleted, for example "
                    "when the user leaves the lock."
                ),
            ),
            AutomationEventCatalogSchema(
                type=EVENT_CHASTER_LOCK_FROZEN,
                label="Chaster lock frozen",
                description="Runs when the Chaster lock is frozen.",
            ),
            AutomationEventCatalogSchema(
                type=EVENT_CHASTER_LOCK_UNFROZEN,
                label="Chaster lock unfrozen",
                description="Runs when the Chaster lock is unfrozen.",
            ),
            AutomationEventCatalogSchema(
                type=EVENT_PURYFI_MEDIA_SCAN,
                label="Image analysed by PuryFi",
                description=(
                    "Runs for each image scanned by PuryFi. Conditions can match "
                    "labels and detection scores."
                ),
                supports_count=True,
            ),
            AutomationEventCatalogSchema(
                type=EVENT_PURYFI_CONNECTION_READY,
                label="PuryFi connected",
                description=(
                    "Runs when PuryFi accepts the plugin connection. Use it to "
                    "reapply the lock configuration after a reconnect."
                ),
            ),
            AutomationEventCatalogSchema(
                type=EVENT_PURYFI_CONNECTION_DISCONNECTED,
                label="PuryFi disconnected",
                description=(
                    "Runs when the PuryFi socket closes after a successful "
                    "connection. Combine it with a frozen-lock condition to "
                    "warn the keyholder."
                ),
            ),
            AutomationEventCatalogSchema(
                type=EVENT_PURYFI_ENABLED,
                label="PuryFi enabled",
                description="Runs when PuryFi is enabled.",
            ),
            AutomationEventCatalogSchema(
                type=EVENT_PURYFI_DISABLED,
                label="PuryFi disabled",
                description=(
                    "Runs when PuryFi is disabled, for example manually while "
                    "the Chaster lock is frozen."
                ),
            ),
            AutomationEventCatalogSchema(
                type=EVENT_PURYFI_LOCKED,
                label="PuryFi locked",
                description=(
                    "Runs when PuryFi reports a lock configuration, for "
                    "example after the lock has been applied."
                ),
            ),
            AutomationEventCatalogSchema(
                type=EVENT_PURYFI_UNLOCKED,
                label="PuryFi unlocked",
                description=(
                    "Runs when PuryFi reports that its lock configuration is "
                    "gone, for example after an emergency unlock."
                ),
            ),
        ],
        actions=[
            AutomationActionCatalogSchema(
                type="puryfi.lock",
                label="Lock PuryFi with the stored or a generated password",
                description=(
                    "Applies the PuryFi lock configuration. Reuses the stored "
                    "password when one exists and generates a new one otherwise."
                ),
                params=[
                    AutomationActionParamCatalogSchema(
                        key="timer_seconds",
                        label="Timer (seconds)",
                        type="number",
                        min=1,
                        max=604_800,
                        help="Optional PuryFi timer. Leave empty for no timer.",
                    )
                ],
            ),
            AutomationActionCatalogSchema(
                type="puryfi.enable",
                label="Enable PuryFi",
                description="Turns PuryFi on.",
            ),
            AutomationActionCatalogSchema(
                type="puryfi.unlock",
                label="Unlock PuryFi with the stored password",
                description=(
                    "Enters the emergency password saved when PuryFi was locked."
                ),
            ),
            AutomationActionCatalogSchema(
                type="puryfi.disable",
                label="Disable PuryFi",
                description="Turns PuryFi off.",
            ),
            AutomationActionCatalogSchema(
                type="puryfi.set_wblist",
                label="Set the whitelist/blacklist configuration",
                description=(
                    "Replaces PuryFi's filter mode and both entry lists. "
                    "Entries use text or regex matching."
                ),
                params=[
                    AutomationActionParamCatalogSchema(
                        key="mode",
                        label="Filter mode",
                        type="text",
                        required=True,
                        help="Either whitelist or blacklist.",
                    ),
                    AutomationActionParamCatalogSchema(
                        key="whitelist",
                        label="Whitelist entries",
                        type="json",
                        required=True,
                        help="List of {mode, value} objects.",
                    ),
                    AutomationActionParamCatalogSchema(
                        key="blacklist",
                        label="Blacklist entries",
                        type="json",
                        required=True,
                        help="List of {mode, value} objects.",
                    ),
                ],
            ),
            AutomationActionCatalogSchema(
                type="puryfi.set_wblist_mode",
                label="Switch the PuryFi filter mode",
                description=(
                    "Switches between whitelist and blacklist without "
                    "changing the configured entries."
                ),
                params=[
                    AutomationActionParamCatalogSchema(
                        key="mode",
                        label="Filter mode",
                        type="text",
                        required=True,
                        help="Either whitelist or blacklist.",
                    )
                ],
            ),
            AutomationActionCatalogSchema(
                type="chaster.add_time",
                label="Add time to the Chaster lock",
                description="Adds seconds to the Chaster lock.",
                params=[
                    AutomationActionParamCatalogSchema(
                        key="seconds",
                        label="Seconds",
                        type="number",
                        required=True,
                        min=1,
                        max=604_800,
                    )
                ],
            ),
            AutomationActionCatalogSchema(
                type="chaster.remove_time",
                label="Remove time from the Chaster lock",
                description="Removes seconds from the Chaster lock.",
                params=[
                    AutomationActionParamCatalogSchema(
                        key="seconds",
                        label="Seconds",
                        type="number",
                        required=True,
                        min=1,
                        max=604_800,
                    )
                ],
            ),
            AutomationActionCatalogSchema(
                type="chaster.freeze",
                label="Freeze the Chaster lock",
                description=(
                    "Freezes the lock, preventing the wearer from making "
                    "changes or ending the session."
                ),
            ),
            AutomationActionCatalogSchema(
                type="chaster.unfreeze",
                label="Unfreeze the Chaster lock",
                description=(
                    "Unfreezes the lock, allowing the wearer to make changes."
                ),
            ),
            AutomationActionCatalogSchema(
                type="chaster.toggle_freeze",
                label="Toggle the Chaster freeze state",
                description=(
                    "Freezes the lock when it is unfrozen and unfreezes it "
                    "when it is frozen."
                ),
            ),
            AutomationActionCatalogSchema(
                type="chaster.pillory",
                label="Put the wearer in pillory",
                description=(
                    "Displays the wearer in the public pillory for the "
                    "specified duration."
                ),
                params=[
                    AutomationActionParamCatalogSchema(
                        key="duration",
                        label="Duration (seconds)",
                        type="number",
                        required=True,
                        min=1,
                        max=604_800,
                    ),
                    AutomationActionParamCatalogSchema(
                        key="reason",
                        label="Reason",
                        type="text",
                        help="Optional reason displayed on the pillory.",
                    ),
                ],
            ),
            AutomationActionCatalogSchema(
                type="chaster.set_timer_visibility",
                label="Show or hide the remaining time",
                description=(
                    "Sets whether the lock's remaining time is visible to "
                    "the wearer."
                ),
                params=[
                    AutomationActionParamCatalogSchema(
                        key="display_remaining_time",
                        label="Display remaining time",
                        type="boolean",
                        required=True,
                        default=True,
                    )
                ],
            ),
            AutomationActionCatalogSchema(
                type="chaster.log",
                label="Write a Chaster log",
                description="Creates a custom log visible in the lock history.",
                params=[
                    AutomationActionParamCatalogSchema(
                        key="title",
                        label="Title",
                        type="text",
                        required=True,
                    ),
                    AutomationActionParamCatalogSchema(
                        key="description",
                        label="Description",
                        type="text",
                    ),
                ],
            ),
        ],
        labels=label_catalog(),
    )
