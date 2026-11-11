import type {
    ChasterExtensionConfigSchema,
    ChasterExtensionSessionSchema,
    PuryfiControlRequestSchema,
    PuryfiControlResultSchema,
    PuryfiWblistConfigurationSchema,
    PuryfiWblistResultSchema,
    SessionPermissionsUpdateSchema,
} from "@/types/api";

import { apiClient } from "./client";

/** Fetch the Chaster session and fetch-or-create its local configuration. */
export async function fetchSession(
    mainToken: string,
    signal?: AbortSignal,
): Promise<ChasterExtensionSessionSchema> {
    const { data } = await apiClient.get<ChasterExtensionSessionSchema>(
        `/api/session/${encodeURIComponent(mainToken)}`,
        { signal },
    );
    return data;
}

/** Update the non-legacy permissions shown on the session page. */
export async function updateSessionPermissions(
    mainToken: string,
    payload: SessionPermissionsUpdateSchema,
    signal?: AbortSignal,
): Promise<ChasterExtensionConfigSchema> {
    const { data } = await apiClient.put<ChasterExtensionConfigSchema>(
        `/api/session/${encodeURIComponent(mainToken)}/permissions`,
        payload,
        { signal },
    );
    return data;
}

/** Generate (or reuse) the wearer's Puryfi WebSocket link token. */
export async function createLinkToken(
    mainToken: string,
    signal?: AbortSignal,
): Promise<ChasterExtensionSessionSchema> {
    const { data } = await apiClient.post<ChasterExtensionSessionSchema>(
        `/api/session/${encodeURIComponent(mainToken)}/link-token`,
        undefined,
        { signal },
    );
    return data;
}

/** Replace PuryFi's whitelist/blacklist configuration from the Control Center. */
export async function updatePuryfiWblist(
    mainToken: string,
    payload: PuryfiWblistConfigurationSchema,
    signal?: AbortSignal,
): Promise<PuryfiWblistResultSchema> {
    const { data } = await apiClient.put<PuryfiWblistResultSchema>(
        `/api/session/${encodeURIComponent(mainToken)}/wblist`,
        payload,
        { signal },
    );
    return data;
}

/** Enable, disable, lock or unlock PuryFi from the Control Center. */
export async function controlPuryfi(
    mainToken: string,
    payload: PuryfiControlRequestSchema,
    signal?: AbortSignal,
): Promise<PuryfiControlResultSchema> {
    const { data } = await apiClient.post<PuryfiControlResultSchema>(
        `/api/session/${encodeURIComponent(mainToken)}/control`,
        payload,
        { signal },
    );
    return data;
}
