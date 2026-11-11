import type { PuryfiWblistConfigurationSchema } from "@/types/api";

export type WblistKind = "whitelist" | "blacklist";

export const WBLIST_KINDS: WblistKind[] = ["whitelist", "blacklist"];
export const MAX_WBLIST_ENTRIES = 1000;
export const MAX_WBLIST_ENTRY_LENGTH = 1000;

export const WBLIST_KIND_LABELS: Record<WblistKind, string> = {
    whitelist: "Whitelist",
    blacklist: "Blacklist",
};

export function emptyWblistConfiguration(): PuryfiWblistConfigurationSchema {
    return { mode: "whitelist", whitelist: [], blacklist: [] };
}

export function normalizeWblistConfiguration(
    configuration: PuryfiWblistConfigurationSchema,
): PuryfiWblistConfigurationSchema {
    return {
        mode: configuration.mode,
        whitelist: configuration.whitelist.map((entry) => ({ ...entry })),
        blacklist: configuration.blacklist.map((entry) => ({ ...entry })),
    };
}

export function wblistSignature(
    configuration: PuryfiWblistConfigurationSchema,
): string {
    return JSON.stringify(configuration);
}

export function validateWblistConfiguration(
    configuration: PuryfiWblistConfigurationSchema,
): string | null {
    for (const kind of WBLIST_KINDS) {
        const entries = configuration[kind];
        if (entries.length > MAX_WBLIST_ENTRIES) {
            return `${WBLIST_KIND_LABELS[kind]} cannot contain more than ${MAX_WBLIST_ENTRIES} entries.`;
        }
        const emptyIndex = entries.findIndex(
            (entry) => entry.value.trim().length === 0,
        );
        if (emptyIndex >= 0) {
            return `${WBLIST_KIND_LABELS[kind]} entry ${emptyIndex + 1} cannot be empty.`;
        }
        const longIndex = entries.findIndex(
            (entry) => entry.value.length > MAX_WBLIST_ENTRY_LENGTH,
        );
        if (longIndex >= 0) {
            return `${WBLIST_KIND_LABELS[kind]} entry ${longIndex + 1} cannot exceed ${MAX_WBLIST_ENTRY_LENGTH} characters.`;
        }
    }
    return null;
}
