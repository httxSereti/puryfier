import type { components } from "@/types/api.generated";

export type { components, operations, paths } from "@/types/api.generated";

/**
 * Backend DTOs generated from the FastAPI OpenAPI document.
 *
 * Regenerate them with `pnpm generate:api` after changing a request or
 * response model; never edit `api.generated.ts` by hand.
 */
export type AutomationActionCatalogSchema = components["schemas"]["AutomationActionCatalogSchema"];
export type AutomationActionSchema = components["schemas"]["AutomationActionSchema"];
export type AutomationActivitySchema = components["schemas"]["AutomationActivitySchema"];
export type AutomationCatalogSchema = components["schemas"]["AutomationCatalogSchema"];
export type AutomationConditionSchema = components["schemas"]["AutomationConditionSchema"];
export type AutomationCreateSchema = components["schemas"]["AutomationCreateSchema"];
export type AutomationExecutionSchema = components["schemas"]["AutomationExecutionSchema"];
export type AutomationLabelCatalogSchema = components["schemas"]["AutomationLabelCatalogSchema"];
export type AutomationLimitsSchema = components["schemas"]["AutomationLimitsSchema"];
export type AutomationListSchema = components["schemas"]["AutomationListSchema"];
export type AutomationPermissionsSchema = components["schemas"]["AutomationPermissionsSchema"];
export type AutomationSchema = components["schemas"]["AutomationSchema"];
export type AutomationTargetSchema = components["schemas"]["AutomationTargetSchema"];
export type AutomationTriggerSchema = components["schemas"]["AutomationTriggerSchema"];
export type AutomationUpdateSchema = components["schemas"]["AutomationUpdateSchema"];
export type CensorPicsConfigSchema = components["schemas"]["CensorPicsConfigSchema"];
export type ChasterExtensionConfigSchema = components["schemas"]["ChasterExtensionConfigSchema"];
export type ChasterExtensionConfigurationSchema =
    components["schemas"]["ChasterExtensionConfigurationSchema"];
export type ChasterExtensionSessionSchema = components["schemas"]["ChasterExtensionSessionSchema"];
export type PuryfiControlRequestSchema = components["schemas"]["PuryfiControlRequestSchema"];
export type PuryfiControlResultSchema = components["schemas"]["PuryfiControlResultSchema"];
export type PuryfiPermissionsSchema = components["schemas"]["PuryfiPermissionsSchema"];
export type PuryfiSupportTierSchema = components["schemas"]["PuryfiSupportTierSchema"];
export type PuryfiWblistConfigurationSchema =
    components["schemas"]["PuryfiWblistConfigurationSchema"];
export type PuryfiWblistEntrySchema = components["schemas"]["PuryfiWblistEntrySchema"];
export type PuryfiWblistResultSchema = components["schemas"]["PuryfiWblistResultSchema"];
export type QueuedActionSchema = components["schemas"]["QueuedActionSchema"];
export type SessionPermissionsUpdateSchema = components["schemas"]["SessionPermissionsUpdateSchema"];

/**
 * Live Pure Vision desktop application connection state reported by PuryFi.
 *
 * `connected` mirrors PuryFi's internal enum: 0 = open (connected),
 * 1 = opening, 2 = closed.
 */
export interface PuryfiPureVisionStateSchema {
    connected: number;
}

/**
 * One queued PuryFi command blocked by missing plugin intents.
 *
 * The payload is already redacted by the backend: secrets such as the
 * emergency lock password never reach the browser.
 */
export interface PuryfiBlockedAction {
    id: string;
    msg_type: string;
    payload: Record<string, unknown>;
    created_at: string | null;
    required_intents: string[];
    missing_intents: string[];
}

/**
 * Payload pushed by the backend's realtime status channel.
 *
 * WebSocket frames are not part of the HTTP OpenAPI document, so this frame
 * stays hand-written. It mirrors the status payload sent by `api/realtime.py`.
 */
export interface PuryfiRealtimeStatus {
    is_online: boolean;
    has_linked_plugin: boolean;
    puryfi_version: string | null;
    puryfi_username: string | null;
    puryfi_support_tier: PuryfiSupportTierSchema | null;
    puryfi_enabled?: boolean | null;
    puryfi_has_lock?: boolean | null;
    puryfi_wblist?: PuryfiWblistConfigurationSchema | null;
    puryfi_purevision?: PuryfiPureVisionStateSchema | null;
    /** Requested intents PuryFi has not granted yet. */
    missing_intents?: string[];
    /** Intents waiting for the user's approval in PuryFi. */
    pending_intents?: string[];
    /** Queued commands that cannot be delivered until the intents are granted. */
    blocked_actions?: PuryfiBlockedAction[];
}
