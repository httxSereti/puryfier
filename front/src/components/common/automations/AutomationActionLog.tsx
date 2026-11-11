import { useCallback, useEffect, useRef, useState } from "react";
import {
    Activity,
    Clock3,
    KeyRound,
    LockKeyhole,
    Power,
    RefreshCw,
    Send,
} from "lucide-react";

import AutomationActivity from "@/components/common/automations/AutomationActivity";
import ErrorAlert from "@/components/ui/error-alert";
import SectionCard from "@/components/ui/section-card";
import SectionSkeleton from "@/components/ui/section-skeleton";
import StatusPill from "@/components/ui/status-pill";
import { Button } from "@/components/ui/button";
import {
    fetchConfigurationActivity,
    fetchSessionActivity,
} from "@/lib/http/automations";
import { queuedActionLabel, queuedActionSummary } from "@/lib/automations";
import { getApiErrorMessage } from "@/lib/errors";
import type {
    AutomationActivitySchema,
    QueuedActionSchema,
} from "@/types/api";

const REFRESH_INTERVAL_MS = 10_000;

interface AutomationActionLogProps {
    mainToken?: string;
    configurationToken?: string;
}

function formatQueuedAt(value: string | null | undefined): string | null {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });
}

function QueuedActionIcon({ action }: { action: QueuedActionSchema }) {
    const className = "size-4";

    if (action.msg_type === "setState") {
        if (action.payload?.path === "lockConfiguration") {
            return <LockKeyhole className={className} aria-hidden="true" />;
        }
        return <Power className={className} aria-hidden="true" />;
    }
    if (
        action.msg_type === "enterLockPassword" ||
        action.msg_type === "enterLockEmergencyServerToken"
    ) {
        return <KeyRound className={className} aria-hidden="true" />;
    }
    return <Send className={className} aria-hidden="true" />;
}

function QueuedActionRow({ action }: { action: QueuedActionSchema }) {
    const createdAt = formatQueuedAt(action.created_at);

    return (
        <li className="flex items-start gap-3 rounded-xl border border-amber-400/[0.12] bg-amber-400/[0.035] px-3.5 py-3">
            <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-amber-400/20 bg-amber-400/10 text-amber-300">
                <QueuedActionIcon action={action} />
            </div>

            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-100">
                        {queuedActionLabel(action)}
                    </p>
                    <StatusPill tone="warning" dot>
                        Queued
                    </StatusPill>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {queuedActionSummary(action)}
                </p>
                {createdAt ? (
                    <time
                        dateTime={action.created_at ?? undefined}
                        className="mt-1 block text-[10px] text-slate-500"
                    >
                        Waiting since {createdAt}
                    </time>
                ) : null}
            </div>
        </li>
    );
}

export default function AutomationActionLog({
    mainToken,
    configurationToken,
}: AutomationActionLogProps) {
    const token = mainToken ?? configurationToken ?? "";
    const isSession = Boolean(mainToken);

    const [data, setData] = useState<AutomationActivitySchema | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const controllerRef = useRef<AbortController | null>(null);

    const load = useCallback(
        async (showLoading: boolean) => {
            if (!token) return;

            controllerRef.current?.abort();
            const controller = new AbortController();
            controllerRef.current = controller;

            if (showLoading) {
                setIsLoading(true);
            } else {
                setIsRefreshing(true);
            }

            try {
                const result = isSession
                    ? await fetchSessionActivity(token, controller.signal)
                    : await fetchConfigurationActivity(
                          token,
                          controller.signal,
                      );
                if (!controller.signal.aborted) {
                    setData(result);
                    setError(null);
                }
            } catch (cause) {
                if (!controller.signal.aborted) {
                    setError(
                        getApiErrorMessage(
                            cause,
                            "Could not load executed and queued actions.",
                        ),
                    );
                }
            } finally {
                if (!controller.signal.aborted) {
                    setIsLoading(false);
                    setIsRefreshing(false);
                }
            }
        },
        [isSession, token],
    );

    useEffect(() => {
        const initial = window.setTimeout(() => {
            void load(true);
        }, 0);
        const timer = window.setInterval(() => {
            void load(false);
        }, REFRESH_INTERVAL_MS);

        return () => {
            window.clearTimeout(initial);
            window.clearInterval(timer);
            controllerRef.current?.abort();
        };
    }, [load]);

    if (!token) return null;

    if (isLoading && !data) {
        return (
            <div className="flex flex-col gap-5">
                <SectionSkeleton rows={2} showAction />
                <SectionSkeleton rows={2} />
            </div>
        );
    }

    if (!data && error) {
        return (
            <ErrorAlert
                message={error}
                onRetry={() => {
                    void load(true);
                }}
            />
        );
    }

    const queuedActions = data?.queued_actions ?? [];
    const executions = data?.executions ?? [];
    const totalExecutions = data?.total_executions ?? executions.length;

    return (
        <div className="flex flex-col gap-5">
            {error ? (
                <ErrorAlert
                    message={error}
                    onRetry={() => {
                        void load(true);
                    }}
                />
            ) : null}

            <SectionCard
                icon={<Activity />}
                title="Queued actions"
                description="Commands waiting for PuryFi to reconnect. Passwords and emergency tokens are masked."
                accent="amber"
                action={
                    <div className="ml-auto flex items-center gap-2">
                        {isRefreshing ? (
                            <span className="hidden text-[10px] text-slate-500 sm:inline">
                                Refreshing…
                            </span>
                        ) : null}
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                                void load(false);
                            }}
                            disabled={isRefreshing}
                            className="h-8 gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 text-[11px] text-slate-300 hover:bg-white/[0.06] hover:text-white"
                        >
                            <RefreshCw
                                className={
                                    isRefreshing ? "animate-spin" : undefined
                                }
                            />
                            Refresh
                        </Button>
                        <StatusPill
                            tone={queuedActions.length > 0 ? "warning" : "neutral"}
                            dot={queuedActions.length > 0}
                        >
                            {queuedActions.length} pending
                        </StatusPill>
                    </div>
                }
            >
                {queuedActions.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-white/10 bg-white/[0.015] px-4 py-5 text-center text-xs leading-relaxed text-slate-500">
                        No queued actions. Commands are delivered immediately
                        when PuryFi is connected.
                    </p>
                ) : (
                    <ul
                        aria-label="Queued actions"
                        className="flex flex-col gap-2"
                    >
                        {queuedActions.map((action) => (
                            <QueuedActionRow key={action.id} action={action} />
                        ))}
                    </ul>
                )}
            </SectionCard>

            <SectionCard
                icon={<Clock3 />}
                title="Executed actions"
                description="The latest automation runs, with the status of every action at run time. The live queue is shown above."
                accent="violet"
                action={
                    <StatusPill
                        tone={totalExecutions > 0 ? "info" : "neutral"}
                    >
                        {totalExecutions} execution
                        {totalExecutions === 1 ? "" : "s"}
                    </StatusPill>
                }
            >
                {totalExecutions > executions.length ? (
                    <p className="mb-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[10px] text-slate-500">
                        Showing the latest {executions.length} of{" "}
                        {totalExecutions} executions.
                    </p>
                ) : null}
                <AutomationActivity executions={executions} />
            </SectionCard>
        </div>
    );
}
