import { Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import StatusPill from "@/components/ui/status-pill";
import {
    MAX_WBLIST_ENTRY_LENGTH,
    WBLIST_KINDS,
    WBLIST_KIND_LABELS,
    type WblistKind,
} from "@/lib/wblist";
import type {
    PuryfiWblistConfigurationSchema,
    PuryfiWblistEntrySchema,
} from "@/types/api";

interface WblistConfigurationFieldsProps {
    value: PuryfiWblistConfigurationSchema;
    onChange: (value: PuryfiWblistConfigurationSchema) => void;
    idPrefix: string;
    disabled?: boolean;
}

export default function WblistConfigurationFields({
    value,
    onChange,
    idPrefix,
    disabled = false,
}: WblistConfigurationFieldsProps) {
    const updateEntry = (
        kind: WblistKind,
        index: number,
        patch: Partial<PuryfiWblistEntrySchema>,
    ) => {
        onChange({
            ...value,
            [kind]: value[kind].map((entry, entryIndex) =>
                entryIndex === index ? { ...entry, ...patch } : entry,
            ),
        });
    };

    const addEntry = (kind: WblistKind) => {
        onChange({
            ...value,
            [kind]: [...value[kind], { mode: "text", value: "" }],
        });
    };

    const removeEntry = (kind: WblistKind, index: number) => {
        onChange({
            ...value,
            [kind]: value[kind].filter(
                (_, entryIndex) => entryIndex !== index,
            ),
        });
    };

    return (
        <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                <label
                    htmlFor={`${idPrefix}-mode`}
                    className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300"
                >
                    Filter mode
                </label>
                <select
                    id={`${idPrefix}-mode`}
                    value={value.mode}
                    disabled={disabled}
                    onChange={(event) =>
                        onChange({
                            ...value,
                            mode: event.target
                                .value as PuryfiWblistConfigurationSchema["mode"],
                        })
                    }
                    className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-[#0F0E16] px-3 text-sm text-white outline-none transition-colors hover:border-white/20 focus:border-cyan-400/50 focus:ring-4 focus:ring-cyan-400/10"
                >
                    <option value="whitelist">Whitelist</option>
                    <option value="blacklist">Blacklist</option>
                </select>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                    {value.mode === "whitelist"
                        ? "Only media matching the whitelist is processed by PuryFi."
                        : "Media matching the blacklist is excluded from PuryFi processing."}
                </p>
            </div>

            {WBLIST_KINDS.map((kind) => {
                const entries = value[kind];
                const title = WBLIST_KIND_LABELS[kind];
                return (
                    <div
                        key={kind}
                        className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <h3 className="text-xs font-semibold text-white">
                                    {title}
                                </h3>
                                <StatusPill tone="neutral">
                                    {entries.length}{" "}
                                    {entries.length === 1
                                        ? "entry"
                                        : "entries"}
                                </StatusPill>
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => addEntry(kind)}
                                disabled={disabled}
                                aria-label={`Add ${kind} entry`}
                                className="h-8 border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] hover:text-white"
                            >
                                <Plus />
                                Add
                            </Button>
                        </div>

                        {entries.length === 0 ? (
                            <p className="mt-3 text-[11px] text-slate-500">
                                No {kind} entries configured.
                            </p>
                        ) : (
                            <div className="mt-3 flex flex-col gap-2">
                                {entries.map((entry, index) => (
                                    <div
                                        key={`${kind}-${index}`}
                                        className="flex flex-col gap-2 sm:flex-row sm:items-center"
                                    >
                                        <select
                                            aria-label={`${title} entry ${index + 1} type`}
                                            value={entry.mode}
                                            disabled={disabled}
                                            onChange={(event) =>
                                                updateEntry(kind, index, {
                                                    mode: event.target
                                                        .value as PuryfiWblistEntrySchema["mode"],
                                                })
                                            }
                                            className="h-10 rounded-xl border border-white/10 bg-[#0F0E16] px-3 text-sm text-white outline-none transition-colors hover:border-white/20 focus:border-cyan-400/50 focus:ring-4 focus:ring-cyan-400/10 sm:w-32"
                                        >
                                            <option value="text">Text</option>
                                            <option value="regex">Regex</option>
                                        </select>
                                        <Input
                                            aria-label={`${title} entry ${index + 1} value`}
                                            value={entry.value}
                                            maxLength={MAX_WBLIST_ENTRY_LENGTH}
                                            disabled={disabled}
                                            onChange={(event) =>
                                                updateEntry(kind, index, {
                                                    value: event.target.value,
                                                })
                                            }
                                            placeholder={
                                                entry.mode === "regex"
                                                    ? "e.g. ^.*\\.jpg$"
                                                    : "e.g. example.com"
                                            }
                                            className="h-10 flex-1 rounded-xl border-white/10 bg-[#0F0E16] text-white placeholder:text-slate-600 hover:border-white/20 focus-visible:border-cyan-400/50 focus-visible:ring-4 focus-visible:ring-cyan-400/10"
                                        />
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            onClick={() =>
                                                removeEntry(kind, index)
                                            }
                                            disabled={disabled}
                                            aria-label={`Remove ${kind} entry ${index + 1}`}
                                            className="h-10 w-10 shrink-0 border border-white/10 bg-white/[0.04] text-slate-400 hover:bg-red-400/10 hover:text-red-300"
                                        >
                                            <Trash2 />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
