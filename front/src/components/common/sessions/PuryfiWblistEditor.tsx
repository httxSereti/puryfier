import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
    CheckCircle2,
    Clock3,
    ListFilter,
    RotateCcw,
    Save,
    ShieldAlert,
    WifiOff,
} from "lucide-react";

import WblistConfigurationFields from "@/components/common/puryfi/WblistConfigurationFields";
import ErrorAlert from "@/components/ui/error-alert";
import { Button } from "@/components/ui/button";
import SectionCard from "@/components/ui/section-card";
import StatusPill from "@/components/ui/status-pill";
import { getApiErrorMessage } from "@/lib/errors";
import { updatePuryfiWblist } from "@/lib/http/session";
import { cn } from "@/lib/utils";
import {
    normalizeWblistConfiguration,
    validateWblistConfiguration,
    wblistSignature,
} from "@/lib/wblist";
import type { PuryfiWblistConfigurationSchema } from "@/types/api";

interface PuryfiWblistEditorProps {
    configuration?: PuryfiWblistConfigurationSchema | null;
    canControl: boolean;
    isLinked: boolean;
    isOnline: boolean;
    mainToken: string;
}

interface Feedback {
    tone: "success" | "queued";
    message: string;
}

function Notice({
    tone,
    children,
}: {
    tone: "warning" | "info";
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
            <span className="mt-0.5 shrink-0 [&>svg]:size-3.5">
                {tone === "warning" ? <ShieldAlert /> : <WifiOff />}
            </span>
            <p>{children}</p>
        </div>
    );
}

export default function PuryfiWblistEditor({
    configuration,
    canControl,
    isLinked,
    isOnline,
    mainToken,
}: PuryfiWblistEditorProps) {
    const [draft, setDraft] =
        useState<PuryfiWblistConfigurationSchema | null>(null);
    const [savedSignature, setSavedSignature] = useState<string | null>(null);
    const [pending, setPending] = useState(false);
    const [feedback, setFeedback] = useState<Feedback | null>(null);
    const [error, setError] = useState<string | null>(null);
    const controllerRef = useRef<AbortController | null>(null);

    useEffect(
        () => () => {
            controllerRef.current?.abort();
        },
        [],
    );

    const live = configuration ? normalizeWblistConfiguration(configuration) : null;
    const liveSignature = live ? wblistSignature(live) : null;
    // `draft` is null until the user edits: the editor then mirrors PuryFi's
    // live configuration without overwriting an unsaved edit when a status
    // frame arrives.
    const effectiveDraft = draft ?? live;
    const editable =
        canControl &&
        isLinked &&
        isOnline &&
        live !== null &&
        effectiveDraft !== null;

    const draftSignature = effectiveDraft
        ? wblistSignature(effectiveDraft)
        : null;
    const dirty =
        effectiveDraft !== null &&
        liveSignature !== null &&
        draftSignature !== liveSignature &&
        draftSignature !== savedSignature;
    const validationError = effectiveDraft
        ? validateWblistConfiguration(effectiveDraft)
        : null;
    const applyDisabled =
        !editable || pending || !dirty || validationError !== null;

    const resetDraft = () => {
        setDraft(null);
        setSavedSignature(null);
        setFeedback(null);
        setError(null);
    };

    const apply = async () => {
        if (!effectiveDraft || applyDisabled) return;

        controllerRef.current?.abort();
        const controller = new AbortController();
        controllerRef.current = controller;

        setPending(true);
        setError(null);
        setFeedback(null);

        try {
            const result = await updatePuryfiWblist(
                mainToken,
                effectiveDraft,
                controller.signal,
            );

            if (controller.signal.aborted) return;

            const applied = normalizeWblistConfiguration(result.configuration);
            setDraft(applied);
            setSavedSignature(
                result.status === "success" ? wblistSignature(applied) : null,
            );
            setFeedback({
                tone: result.status === "success" ? "success" : "queued",
                message:
                    result.status === "success"
                        ? "Whitelist and blacklist configuration applied to PuryFi."
                        : "Configuration queued. It will be applied when PuryFi reconnects.",
            });
        } catch (cause) {
            if (!controller.signal.aborted) {
                setError(
                    getApiErrorMessage(
                        cause,
                        "Could not update the whitelist. Please try again.",
                    ),
                );
            }
        } finally {
            if (!controller.signal.aborted) {
                setPending(false);
            }
        }
    };

    const modeLabel =
        effectiveDraft?.mode === "blacklist"
            ? "Blacklist mode"
            : "Whitelist mode";

    return (
        <SectionCard
            icon={<ListFilter />}
            title="Whitelist / Blacklist"
            description="Control which media PuryFi processes, using plain text or regular expressions."
            accent="amber"
            action={
                effectiveDraft ? (
                    <StatusPill tone="info">{modeLabel}</StatusPill>
                ) : undefined
            }
        >
            {!canControl ? (
                <Notice tone="warning">
                    The keyholder has not allowed you to control PuryFi for this
                    lock.
                </Notice>
            ) : !isLinked ? (
                <Notice tone="warning">
                    Link PuryFi from the Home tab before editing its filters.
                </Notice>
            ) : !isOnline ? (
                <Notice tone="info">
                    PuryFi is offline. Filters stay read-only until the plugin
                    reconnects so its live configuration cannot be overwritten.
                </Notice>
            ) : !configuration || !effectiveDraft ? (
                <Notice tone="info">
                    PuryFi has not shared its live filter configuration yet.
                    Make sure the plugin is online and grants the read
                    permission.
                </Notice>
            ) : (
                <div className="flex flex-col gap-4">
                    <WblistConfigurationFields
                        value={effectiveDraft}
                        onChange={(value) => {
                            setFeedback(null);
                            setSavedSignature(null);
                            setDraft(value);
                        }}
                        idPrefix="puryfi-wblist"
                        disabled={pending}
                    />

                    {validationError ? (
                        <p className="text-xs text-amber-200/90">
                            {validationError}
                        </p>
                    ) : null}

                    {error ? (
                        <ErrorAlert
                            title="Filter update failed"
                            message={error}
                        />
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

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] pt-3">
                        <p className="text-[10px] leading-relaxed text-slate-500">
                            PuryFi remains the source of truth: changes apply
                            only when you save.
                        </p>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={resetDraft}
                                disabled={!dirty || pending}
                                className="text-slate-400 hover:text-white"
                            >
                                <RotateCcw />
                                Reset
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                    void apply();
                                }}
                                disabled={applyDisabled}
                                aria-label="Apply whitelist and blacklist"
                                className="bg-amber-400 text-slate-950 hover:bg-amber-300"
                            >
                                {pending ? (
                                    <Clock3 className="animate-pulse" />
                                ) : (
                                    <Save />
                                )}
                                {pending ? "Applying…" : "Apply"}
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </SectionCard>
    );
}
