import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PuryfiControlCenter from "@/components/common/sessions/PuryfiControlCenter";
import { controlPuryfi } from "@/lib/http/session";
import { makeSession } from "@/test/fixtures";
import type { PuryfiRealtimeStatus } from "@/types/api";

vi.mock("@/lib/http/session", () => ({
    controlPuryfi: vi.fn(),
    updatePuryfiWblist: vi.fn(),
}));

const controlPuryfiMock = vi.mocked(controlPuryfi);

const onlineStatus: PuryfiRealtimeStatus = {
    is_online: true,
    has_linked_plugin: true,
    puryfi_version: "0.8.8.0",
    puryfi_username: "alice",
    puryfi_support_tier: null,
    puryfi_enabled: true,
    puryfi_has_lock: false,
};

function renderCenter(
    overrides: Parameters<typeof makeSession>[0] = {},
    liveStatus: PuryfiRealtimeStatus | null = onlineStatus,
) {
    const session = makeSession({
        role: "keyholder",
        is_online: true,
        has_linked_plugin: true,
        ...overrides,
    });
    const onSessionUpdated = vi.fn();

    render(
        <PuryfiControlCenter
            session={session}
            liveStatus={liveStatus}
            mainToken="main-token"
            onSessionUpdated={onSessionUpdated}
        />,
    );

    return { session, onSessionUpdated };
}

beforeEach(() => {
    controlPuryfiMock.mockReset();
});

describe("PuryfiControlCenter", () => {
    it("enables and disables PuryFi from the power card", async () => {
        controlPuryfiMock.mockResolvedValue({
            action: "disable",
            status: "success",
            session: makeSession({ role: "keyholder", is_online: true }),
        });
        const user = userEvent.setup();

        renderCenter();

        expect(screen.getByRole("button", { name: "Enable PuryFi" })).toBeDisabled();
        await user.click(screen.getByRole("button", { name: "Disable PuryFi" }));

        await waitFor(() =>
            expect(controlPuryfiMock).toHaveBeenCalledWith(
                "main-token",
                { action: "disable" },
                expect.any(AbortSignal),
            ),
        );
        expect(await screen.findByRole("status")).toHaveTextContent(
            "PuryFi is now disabled.",
        );
    });

    it("sends the lock timer in seconds", async () => {
        controlPuryfiMock.mockResolvedValue({
            action: "lock",
            status: "success",
            session: makeSession({ role: "keyholder", is_online: true }),
        });
        const user = userEvent.setup();

        renderCenter();

        const timer = screen.getByLabelText("Lock timer");
        await user.clear(timer);
        await user.type(timer, "15");
        await user.click(screen.getByRole("button", { name: "Lock PuryFi" }));

        await waitFor(() =>
            expect(controlPuryfiMock).toHaveBeenCalledWith(
                "main-token",
                { action: "lock", timer_seconds: 900 },
                expect.any(AbortSignal),
            ),
        );
    });

    it("updates the session after a lock and mentions the emergency password", async () => {
        const lockedSession = makeSession({
            role: "keyholder",
            is_online: true,
            has_linked_plugin: true,
            lock_password: "generated-secret",
        });
        controlPuryfiMock.mockResolvedValue({
            action: "lock",
            status: "success",
            session: lockedSession,
        });
        const user = userEvent.setup();

        const { onSessionUpdated } = renderCenter();

        await user.click(screen.getByRole("button", { name: "Lock PuryFi" }));

        await waitFor(() =>
            expect(onSessionUpdated).toHaveBeenCalledWith(lockedSession),
        );
        expect(await screen.findByRole("status")).toHaveTextContent(
            "emergency password is available on the Home tab",
        );
    });

    it("reports a queued command when PuryFi is offline", async () => {
        controlPuryfiMock.mockResolvedValue({
            action: "enable",
            status: "queued",
            session: makeSession({ role: "keyholder", has_linked_plugin: true }),
        });
        const user = userEvent.setup();

        renderCenter(
            { is_online: false, has_linked_plugin: true },
            {
                ...onlineStatus,
                is_online: false,
                puryfi_enabled: false,
                puryfi_has_lock: null,
            },
        );

        await user.click(screen.getByRole("button", { name: "Enable PuryFi" }));

        expect(await screen.findByRole("status")).toHaveTextContent(
            "Enable command queued",
        );
    });

    it("keeps the controls disabled for a wearer without permission", () => {
        renderCenter({
            role: "wearer",
            effective_wearer_can_control: false,
        });

        expect(
            screen.getByText(/keyholder has not allowed the wearer/),
        ).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Enable PuryFi" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Disable PuryFi" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Lock PuryFi" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Unlock PuryFi" })).toBeDisabled();
    });

    it.each([
        [{ connected: 0 }, "Pure Vision connected"],
        [{ connected: 1 }, "Pure Vision connecting"],
        [{ connected: 2 }, "Pure Vision disconnected"],
    ])("shows the Pure Vision state as %s", (purevision, label) => {
        renderCenter({}, { ...onlineStatus, puryfi_purevision: purevision });

        expect(screen.getByText(label)).toBeInTheDocument();
    });

    it("hides the Pure Vision pill when the state is unavailable", () => {
        renderCenter({}, { ...onlineStatus, puryfi_purevision: null });

        expect(screen.queryByText(/Pure Vision/)).not.toBeInTheDocument();
    });

    it("shows an API error without clearing the previous session", async () => {
        controlPuryfiMock.mockRejectedValue(new Error("No stored password"));
        const user = userEvent.setup();

        const { onSessionUpdated } = renderCenter(
            {
                is_online: true,
                has_linked_plugin: true,
            },
            {
                ...onlineStatus,
                puryfi_enabled: true,
                puryfi_has_lock: true,
            },
        );

        await user.click(screen.getByRole("button", { name: "Unlock PuryFi" }));

        expect(await screen.findByRole("alert")).toHaveTextContent(
            "No stored password",
        );
        expect(onSessionUpdated).not.toHaveBeenCalled();
    });
});
