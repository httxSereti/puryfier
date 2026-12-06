import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
    CheckCircle2,
    Clock3,
    Gamepad2,
    KeyRound,
    LoaderCircle,
    LockKeyhole,
    Power,
    PowerOff,
    ShieldAlert,
    Timer,
    Unlock,
    Wifi,
    WifiOff,
} from "lucide-react";

import PuryfiWblistEditor from "@/components/common/sessions/PuryfiWblistEditor";
import ErrorAlert from "@/components/ui/error-alert";
import NumberInput from "@/components/ui/number-input";
import SectionCard from "@/components/ui/section-card";
import StatusPill from "@/components/ui/status-pill";
import { Button } from "@/components/ui/button";
import { getApiErrorMessage } from "@/lib/errors";
import { controlPuryfi } from "@/lib/http/session";
import { cn } from "@/lib/utils";
import type {
    ChasterExtensionSessionSchema,
    PuryfiControlRequestSchema,
    PuryfiRealtimeStatus,
} from "@/types/api";

type ControlAction = PuryfiControlRequestSchema["action"];

interface PuryfiControlCenterProps {
    session: ChasterExtensionSessionSchema;
    liveStatus?: PuryfiRealtimeStatus | null;
    mainToken: string;
    onSessionUpdated: (session: ChasterExtensionSessionSchema) => void;
}

interface Feedback {
    tone: "success" | "queued";
    message: string;
}

const SUCCESS_MESSAGES: Record<ControlAction, string> = {
    enable: "PuryFi is now enabled.",
    disable: "PuryFi is now disabled.",
    lock: "PuryFi is now locked.",
    unlock: "PuryFi is now unlocked.",
};

const PENDING_LABELS: Record<ControlAction, string> = {
    enable: "Enabling…",
    disable: "Disabling…",
    lock: "Locking…",
    unlock: "Unlocking…",
};

function queuedMessage(action: ControlAction): string {
    const label = {
        enable: "Enable",
        disable: "Disable",
        lock: "Lock",
        unlock: "Unlock",
    }[action];
    return `${label} command queued. It will be delivered when PuryFi reconnects.`;
}

interface PureVisionDisplay {
    label: string;
    tone: "online" | "warning" | "neutral";
    pulse?: boolean;
}

function describePureVision(
    state: PuryfiRealtimeStatus["puryfi_purevision"],
): PureVisionDisplay | null {
    if (!state) return null;

    switch (state.connected) {
        case 0:
            return { label: "Pure Vision connected", tone: "online" };
        case 1:
            return {
                label: "Pure Vision connecting",
                tone: "warning",
                pulse: true,
            };
        case 2:
            return { label: "Pure Vision disconnected", tone: "neutral" };
        default:
            return {
                label: `Pure Vision (${state.connected})`,
                tone: "neutral",
            };
    }
}

function Notice({
    tone,
    icon,
    children,
}: {
    tone: "warning" | "info";
    icon: ReactNode;
    children: ReactNode;
}) {
    return (
        <div
            role="note"
            className={cn(
                "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-relaxed",
                tone === "warning"
                    ? "border-amber-400/20 bg-amber-400/[0.06] text-amber-100/80"
                    : "border-cyan-400/15 bg-cyan-400/[0.05] text-cyan-100/80",
            )}
        >
            <span className="mt-0.5 shrink-0 [&>svg]:size-3.5">{icon}</span>
            <p>{children}</p>
        </div>
    );
}

export default function PuryfiControlCenter({
    session,
    liveStatus,
    mainToken,
    onSessionUpdated,
}: PuryfiControlCenterProps) {
    const [pending, setPending] = useState<ControlAction | null>(null);
    const [feedback, setFeedback] = useState<Feedback | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [timerMinutes, setTimerMinutes] = useState(0);
    const controllerRef = useRef<AbortController | null>(null);

    useEffect(
        () => () => {
            controllerRef.current?.abort();
        },
        [],
    );

    const isOnline = liveStatus?.is_online ?? session.is_online;
    const version = liveStatus?.puryfi_version ?? session.puryfi_version;
    const enabled = liveStatus?.puryfi_enabled ?? null;
    const hasLock = liveStatus?.puryfi_has_lock ?? null;
    const purevision = describePureVision(liveStatus?.puryfi_purevision);
    const isLinked = session.has_linked_plugin;
    const canControl =
        session.role === "keyholder" ||
        (session.role === "wearer" && session.effective_wearer_can_control);
    const busy = pending !== null;
    const actionsDisabled = !canControl || !isLinked || busy;

    const run = async (action: ControlAction) => {
        if (actionsDisabled) return;

        controllerRef.current?.abort();
        const controller = new AbortController();
        controllerRef.current = controller;

        setPending(action);
        setError(null);
        setFeedback(null);

        try {
            const payload: PuryfiControlRequestSchema =
                action === "lock" && timerMinutes > 0
                    ? { action, timer_seconds: timerMinutes * 60 }
                    : { action };
            const result = await controlPuryfi(
                mainToken,
                payload,
                controller.signal,
            );

            if (controller.signal.aborted) return;

            onSessionUpdated(result.session);
            setFeedback({
                tone: result.status === "success" ? "success" : "queued",
                message:
                    result.status === "success"
                        ? action === "lock" && result.session.lock_password
                            ? `${SUCCESS_MESSAGES.lock} The emergency password is available on the Home tab.`
                            : SUCCESS_MESSAGES[action]
                        : queuedMessage(action),
            });
        } catch (cause) {
            if (!controller.signal.aborted) {
                setError(
                    getApiErrorMessage(
                        cause,
                        "Could not control PuryFi. Please try again.",
                    ),
                );
            }
        } finally {
            if (!controller.signal.aborted) {
                setPending(null);
            }
        }
    };

    const permissionMessage =
        session.role === "wearer"
            ? "The keyholder has not allowed the wearer to control PuryFi for this lock."
            : "Your role cannot control PuryFi for this lock.";

    return (
        <div className="flex flex-col gap-5">
            <section className="flex flex-col gap-4 rounded-2xl border border-cyan-400/15 bg-gradient-to-br from-cyan-400/[0.07] via-[#17151F] to-[#17151F] p-5 shadow-xl shadow-black/20">
                <div className="flex items-start gap-3">
                    <div className="relative flex size-11 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-300">
                        <Gamepad2 className="size-5" />
                        <span
                            className={cn(
                                "absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-[#17151F]",
                                isOnline ? "bg-emerald-400" : "bg-slate-500",
                            )}
                        />
                    </div>

                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-sm font-semibold text-white">
                                Control Center
                            </h2>
                            <StatusPill
                                tone={isOnline ? "online" : "offline"}
                                dot
                                pulse={isOnline}
                            >
                                {isOnline ? "Online" : "Offline"}
                            </StatusPill>
                            {enabled != null ? (
                                <StatusPill
                                    tone={enabled ? "online" : "neutral"}
                                >
                                    {enabled ? "Enabled" : "Disabled"}
                                </StatusPill>
                            ) : null}
                            {hasLock != null ? (
                                <StatusPill
                                    tone={hasLock ? "info" : "neutral"}
                                >
                                    {hasLock ? "Lock set" : "No lock"}
                                </StatusPill>
                            ) : null}
                            {version ? (
                                <StatusPill tone="neutral">v{version}</StatusPill>
                            ) : null}
                            {purevision ? (
                                <StatusPill
                                    tone={purevision.tone}
                                    dot
                                    pulse={purevision.pulse}
                                >
                                    {purevision.label}
                                </StatusPill>
                            ) : null}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-400">
                            Operate PuryFi without leaving Chaster. Commands are
                            delivered immediately when PuryFi is online and
                            queued until it reconnects otherwise.
                        </p>
                    </div>
                </div>

                {!canControl ? (
                    <Notice tone="warning" icon={<ShieldAlert />}>
                        {permissionMessage}
                    </Notice>
                ) : !isLinked ? (
                    <Notice tone="warning" icon={<ShieldAlert />}>
                        Link PuryFi from the Home tab before using the Control
                        Center.
                    </Notice>
                ) : !isOnline ? (
                    <Notice tone="info" icon={<WifiOff />}>
                        PuryFi is offline. Commands will stay queued and be
                        delivered when it reconnects.
                    </Notice>
                ) : null}

                {error ? (
                    <ErrorAlert title="PuryFi control failed" message={error} />
                ) : null}

                {feedback ? (
                    <div
                        role="status"
                        className={cn(
                            "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-relaxed",
                            feedback.tone === "success"
                                ? "border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-100/85"
                                : "border-amber-400/20 bg-amber-400/[0.06] text-amber-100/85",
                        )}
                    >
                        <span className="mt-0.5 shrink-0 [&>svg]:size-3.5">
                            {feedback.tone === "success" ? (
                                <CheckCircle2 />
                            ) : (
                                <Clock3 />
                            )}
                        </span>
                        <p>{feedback.message}</p>
                    </div>
                ) : null}
            </section>

            <div className="grid gap-5 lg:grid-cols-2">
                <SectionCard
                    icon={<Power />}
                    title="Power"
                    description="Enable or disable PuryFi for this lock."
                    accent="emerald"
                    action={
                        <StatusPill
                            tone={enabled === true ? "online" : "neutral"}
                            dot={enabled === true}
                        >
                            {enabled == null
                                ? "Unknown"
                                : enabled
                                  ? "Enabled"
                                  : "Disabled"}
                        </StatusPill>
                    }
                >
                    <div className="grid gap-2 sm:grid-cols-2">
                        <Button
                            type="button"
                            onClick={() => {
                                void run("enable");
                            }}
                            disabled={actionsDisabled || enabled === true}
                            aria-label="Enable PuryFi"
                            className="bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                        >
                            {pending === "enable" ? (
                                <LoaderCircle className="animate-spin" />
                            ) : (
                                <Wifi />
                            )}
                            {pending === "enable" ? "Enabling…" : "Enable"}
                        </Button>
                        <Button
                            type="button"
                            onClick={() => {
                                void run("disable");
                            }}
                            disabled={actionsDisabled || enabled === false}
                            aria-label="Disable PuryFi"
                            className="border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] hover:text-white"
                        >
                            {pending === "disable" ? (
                                <LoaderCircle className="animate-spin" />
                            ) : (
                                <PowerOff />
                            )}
                            {pending === "disable" ? "Disabling…" : "Disable"}
                        </Button>
                    </div>
                </SectionCard>

                <SectionCard
                    icon={<LockKeyhole />}
                    title="Lock"
                    description="Lock PuryFi with the saved password, or unlock it."
                    accent="violet"
                    action={
                        <StatusPill
                            tone={hasLock === true ? "info" : "neutral"}
                            dot={hasLock === true}
                        >
                            {hasLock == null
                                ? "Unknown"
                                : hasLock
                                  ? "Lock set"
                                  : "No lock"}
                        </StatusPill>
                    }
                >
                    <div className="flex flex-col gap-3">
                        <div className="space-y-1.5">
                            <label
                                htmlFor="puryfi-control-timer"
                                className="flex items-center gap-1.5 text-[11px] text-slate-400"
                            >
                                <Timer className="size-3.5" />
                                Lock timer
                            </label>
                            <NumberInput
                                id="puryfi-control-timer"
                                value={timerMinutes}
                                onChange={setTimerMinutes}
                                min={0}
                                max={43_200}
                                suffix="minutes"
                                disabled={actionsDisabled || hasLock === true}
                            />
                            <p className="text-[10px] leading-relaxed text-slate-500">
                                0 minutes keeps the lock until it is unlocked.
                                The timer only applies when locking.
                            </p>
                        </div>

                        <div className="grid gap-2 sm:grid-cols-2">
                            <Button
                                type="button"
                                onClick={() => {
                                    void run("lock");
                                }}
                                disabled={actionsDisabled || hasLock === true}
                                aria-label="Lock PuryFi"
                                className="bg-violet-500 text-slate-950 hover:bg-violet-400"
                            >
                                {pending === "lock" ? (
                                    <LoaderCircle className="animate-spin" />
                                ) : (
                                    <LockKeyhole />
                                )}
                                {pending === "lock"
                                    ? PENDING_LABELS.lock
                                    : "Lock"}
                            </Button>
                            <Button
                                type="button"
                                onClick={() => {
                                    void run("unlock");
                                }}
                                disabled={actionsDisabled || hasLock === false}
                                aria-label="Unlock PuryFi"
                                className="border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] hover:text-white"
                            >
                                {pending === "unlock" ? (
                                    <LoaderCircle className="animate-spin" />
                                ) : (
                                    <Unlock />
                                )}
                                {pending === "unlock"
                                    ? PENDING_LABELS.unlock
                                    : "Unlock"}
                            </Button>
                        </div>

                        <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500">
                            <KeyRound className="mt-0.5 size-3 shrink-0" />
                            Locking reuses the password stored for this lock and
                            generates one when none exists. Unlocking requires
                            that stored password.
                        </p>
                    </div>
                </SectionCard>
            </div>

            <PuryfiWblistEditor
                configuration={liveStatus?.puryfi_wblist ?? null}
                canControl={canControl}
                isLinked={isLinked}
                isOnline={isOnline}
                mainToken={mainToken}
            />
        </div>
    );
}
