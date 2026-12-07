import { useId, useState } from "react";
import { ChevronDown, ChevronUp, Clock3, ShieldAlert } from "lucide-react";

import StatusPill from "@/components/ui/status-pill";
import { queuedActionLabel, queuedActionSummary } from "@/lib/automations";
import { puryfiIntentLabel } from "@/lib/puryfiIntents";
import { cn } from "@/lib/utils";
import type { PuryfiRealtimeStatus } from "@/types/api";

interface PuryfiIntentAlertProps {
    status: PuryfiRealtimeStatus | null | undefined;
    role?: string;
}

export default function PuryfiIntentAlert({
    status,
    role,
}: PuryfiIntentAlertProps) {
    const [expanded, setExpanded] = useState(true);
    const detailsId = useId();
    const missing = status?.missing_intents ?? [];
    if (!status || missing.length === 0) return null;

    const pending = new Set(status.pending_intents ?? []);
    const blocked = status.blocked_actions ?? [];
    const allPending = missing.every((intent) => pending.has(intent));
    const approvalHint =
        role === "keyholder"
            ? "Ask the wearer to open PuryFi → Plugins → Puryfier and approve the missing permissions."
            : "Open PuryFi → Plugins → Puryfier and approve the missing permissions.";

    return (
        <section
            role="alert"
            aria-label="PuryFi permissions"
            className="rounded-2xl border border-amber-400/25 bg-amber-400/[0.07] px-4 py-3.5 shadow-xl shadow-black/20"
        >
            <div className="flex items-start gap-3">
                <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-400/10 text-amber-300">
                    {allPending ? (
                        <Clock3 className="size-4" />
                    ) : (
                        <ShieldAlert className="size-4" />
                    )}
                </div>

                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-semibold text-white">
                            {allPending
                                ? "PuryFi permissions pending"
                                : "PuryFi permissions missing"}
                        </h2>
                        <StatusPill tone="warning" dot>
                            {missing.length} missing
                        </StatusPill>
                        {blocked.length > 0 ? (
                            <StatusPill tone="offline">
                                {blocked.length} action
                                {blocked.length === 1 ? "" : "s"} blocked
                            </StatusPill>
                        ) : null}

                        <button
                            type="button"
                            onClick={() => setExpanded((current) => !current)}
                            aria-expanded={expanded}
                            aria-controls={detailsId}
                            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-amber-400/20 bg-amber-400/[0.08] px-2 py-1 text-[10px] font-medium text-amber-100/80 transition hover:bg-amber-400/[0.14] hover:text-amber-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                        >
                            {expanded ? (
                                <ChevronUp className="size-3" />
                            ) : (
                                <ChevronDown className="size-3" />
                            )}
                            {expanded ? "Collapse" : "Expand"}
                        </button>
                    </div>

                    <p className="mt-1 text-xs leading-relaxed text-amber-100/75">
                        {blocked.length > 0
                            ? `${blocked.length} queued action${
                                  blocked.length === 1 ? " is" : "s are"
                              } waiting for PuryFi permissions.`
                            : "Puryfier is waiting for PuryFi permissions."}
                        {expanded ? ` ${approvalHint}` : null}
                    </p>

                    {expanded ? (
                        <div
                            id={detailsId}
                            className="mt-3 flex flex-col gap-3"
                        >
                            <div>
                                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-200/60">
                                    Permissions
                                </p>
                                <ul
                                    aria-label="Missing PuryFi permissions"
                                    className="mt-1.5 flex flex-wrap gap-1.5"
                                >
                                    {missing.map((intent) => (
                                        <li
                                            key={intent}
                                            className={cn(
                                                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
                                                pending.has(intent)
                                                    ? "border-amber-400/25 bg-amber-400/10 text-amber-200"
                                                    : "border-rose-400/20 bg-rose-400/[0.07] text-rose-200",
                                            )}
                                        >
                                            {puryfiIntentLabel(intent)}
                                            {pending.has(intent) ? (
                                                <span className="text-amber-300/60">
                                                    pending
                                                </span>
                                            ) : null}
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            {blocked.length > 0 ? (
                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-200/60">
                                        Queued actions on hold
                                    </p>
                                    <ul className="mt-1 divide-y divide-amber-400/10 rounded-xl border border-amber-400/15 bg-black/10 px-3">
                                        {blocked.slice(0, 3).map((action) => (
                                            <li
                                                key={action.id}
                                                className="flex items-start justify-between gap-3 py-2"
                                            >
                                                <div className="min-w-0">
                                                    <p className="truncate text-xs font-medium text-amber-50">
                                                        {queuedActionLabel(
                                                            action,
                                                        )}
                                                    </p>
                                                    <p className="mt-0.5 text-[10px] leading-relaxed text-amber-100/55">
                                                        {queuedActionSummary(
                                                            action,
                                                        )}
                                                    </p>
                                                </div>
                                                <span className="shrink-0 rounded-full border border-amber-400/20 bg-amber-400/[0.08] px-2 py-0.5 text-[10px] text-amber-200/80">
                                                    {action.missing_intents
                                                        .map(puryfiIntentLabel)
                                                        .join(", ")}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                    {blocked.length > 3 ? (
                                        <p className="mt-1.5 text-[10px] text-amber-100/55">
                                            And {blocked.length - 3} more queued
                                            action
                                            {blocked.length - 3 === 1
                                                ? ""
                                                : "s"}
                                            .
                                        </p>
                                    ) : null}
                                </div>
                            ) : null}
                        </div>
                    ) : null}
                </div>
            </div>
        </section>
    );
}
