import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Session from "@/pages/Session";
import { usePuryfiRealtimeStatus } from "@/hooks/usePuryfiRealtimeStatus";
import {
    controlPuryfi,
    fetchSession,
    updateSessionPermissions,
} from "@/lib/http/session";
import {
    clearLocationHash,
    defaultConfig,
    makeSession,
    setChasterHash,
} from "@/test/fixtures";

vi.mock("@/lib/http/session", () => ({
    fetchSession: vi.fn(),
    createLinkToken: vi.fn(),
    controlPuryfi: vi.fn(),
    updatePuryfiWblist: vi.fn(),
    updateSessionPermissions: vi.fn(),
}));

vi.mock("@/components/common/automations/AutomationsSection", () => ({
    default: () => <div>Detailed automations</div>,
}));

vi.mock("@/components/common/automations/AutomationActionLog", () => ({
    default: () => <div>Executed and queued actions</div>,
}));

vi.mock("@/hooks/usePuryfiRealtimeStatus", () => ({
    usePuryfiRealtimeStatus: vi.fn(() => null),
}));

const fetchSessionMock = vi.mocked(fetchSession);
const controlPuryfiMock = vi.mocked(controlPuryfi);
const updateSessionPermissionsMock = vi.mocked(updateSessionPermissions);
const realtimeStatusMock = vi.mocked(usePuryfiRealtimeStatus);

beforeEach(() => {
    clearLocationHash();
    fetchSessionMock.mockReset();
    controlPuryfiMock.mockReset();
    updateSessionPermissionsMock.mockReset();
    realtimeStatusMock.mockReset();
    realtimeStatusMock.mockReturnValue(null);
});

afterEach(() => {
    clearLocationHash();
});

describe("Session page", () => {
    it("renders a wearer session with the Puryfi linking steps", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(makeSession());

        render(<Session />);

        expect(await screen.findByText("Puryfi is not linked")).toBeInTheDocument();
        expect(screen.getByText("wearer")).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Generate WebSocket URL" }),
        ).toBeInTheDocument();
        expect(fetchSessionMock).toHaveBeenCalledWith("main-token", expect.any(AbortSignal));
    });

    it("shows the emergency password to the keyholder only after reveal", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(
            makeSession({
                role: "keyholder",
                is_online: true,
                has_linked_plugin: true,
                puryfi_version: "0.8.7.1",
                puryfi_username: "alice",
                puryfi_support_tier: { level: 2, name: "Supporter" },
                lock_password: "emergency-secret",
            }),
        );
        const user = userEvent.setup();

        render(<Session />);

        expect(await screen.findByText("Puryfi connected")).toBeInTheDocument();
        expect(screen.getByText("v0.8.7.1")).toBeInTheDocument();
        expect(screen.getAllByText(/alice/).length).toBeGreaterThan(0);
        expect(screen.getByText("Supporter")).toBeInTheDocument();
        expect(screen.getByText("Emergency password")).toBeInTheDocument();
        expect(screen.queryByText("emergency-secret")).not.toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Reveal password" }));

        expect(screen.getByText("emergency-secret")).toBeInTheDocument();
    });

    it("shows the live PuryFi enabled and lock state", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(
            makeSession({
                is_online: true,
                has_linked_plugin: true,
                puryfi_version: "0.8.8.0",
            }),
        );
        realtimeStatusMock.mockReturnValue({
            is_online: true,
            has_linked_plugin: true,
            puryfi_version: "0.8.8.0",
            puryfi_username: "alice",
            puryfi_support_tier: { level: 2, name: "Supporter" },
            puryfi_enabled: true,
            puryfi_has_lock: true,
        });

        render(<Session />);

        expect(await screen.findByText("Puryfi connected")).toBeInTheDocument();
        expect(screen.getByText("Enabled")).toBeInTheDocument();
        expect(screen.getByText("Lock set")).toBeInTheDocument();
    });

    it("shows the intent alert directly below the development card", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(
            makeSession({
                role: "keyholder",
                is_online: true,
                has_linked_plugin: true,
            }),
        );
        realtimeStatusMock.mockReturnValue({
            is_online: true,
            has_linked_plugin: true,
            puryfi_version: "0.8.8.0",
            puryfi_username: "alice",
            puryfi_support_tier: null,
            missing_intents: [
                "writeEnabledState",
                "writeWBlistConfigurationState",
            ],
            pending_intents: ["writeEnabledState"],
            blocked_actions: [
                {
                    id: "queued-1",
                    msg_type: "setState",
                    payload: { path: "enabled", value: true },
                    created_at: "2026-12-06T12:00:00Z",
                    required_intents: ["writeEnabledState"],
                    missing_intents: ["writeEnabledState"],
                },
            ],
        });

        const user = userEvent.setup();
        render(<Session />);

        const alert = await screen.findByRole("alert");
        const developmentCard = screen.getByText("Puryfier is in development");

        expect(
            developmentCard.compareDocumentPosition(alert) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(alert).toHaveTextContent("PuryFi permissions missing");
        expect(alert).toHaveTextContent("Enable or disable PuryFi");
        expect(alert).toHaveTextContent("Edit the whitelist/blacklist");
        expect(alert).toHaveTextContent("Enable PuryFi");
        expect(alert).toHaveTextContent("1 action blocked");
        expect(alert).toHaveTextContent(
            "Ask the wearer to open PuryFi → Plugins → Puryfier",
        );

        await user.click(
            screen.getByRole("button", { name: "Collapse" }),
        );
        expect(
            screen.queryAllByText("Enable or disable PuryFi"),
        ).toHaveLength(0);
        expect(
            screen.getByRole("button", { name: "Expand" }),
        ).toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Expand" }));
        expect(
            screen.getAllByText("Enable or disable PuryFi").length,
        ).toBeGreaterThan(0);
    });

    it("tells the wearer how to approve the missing intents", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(makeSession({ role: "wearer" }));
        realtimeStatusMock.mockReturnValue({
            is_online: true,
            has_linked_plugin: true,
            puryfi_version: "0.8.8.0",
            puryfi_username: "alice",
            puryfi_support_tier: null,
            missing_intents: ["readUserState"],
            pending_intents: ["readUserState"],
        });

        render(<Session />);

        const alert = await screen.findByRole("alert");
        expect(alert).toHaveTextContent("Open PuryFi → Plugins → Puryfier");
        expect(alert).toHaveTextContent("Read the PuryFi profile");
        expect(alert).toHaveTextContent("pending");
    });

    it("shows the offline state for a linked plugin", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(
            makeSession({ has_linked_plugin: true, link_token: "link-token" }),
        );

        render(<Session />);

        expect(await screen.findByText("Puryfi is offline")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "View WebSocket URL" })).toBeInTheDocument();
    });

    it("explains that no token was provided", () => {
        render(<Session />);

        expect(screen.getByText("No login token detected in URL.")).toBeInTheDocument();
        expect(fetchSessionMock).not.toHaveBeenCalled();
    });

    it("retries a failed session request", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock
            .mockRejectedValueOnce(new Error("Session expired"))
            .mockResolvedValueOnce(makeSession());
        const user = userEvent.setup();

        render(<Session />);

        expect(await screen.findByText("Session expired")).toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Retry" }));

        await waitFor(() => expect(screen.getByText("Puryfi is not linked")).toBeInTheDocument());
        expect(fetchSessionMock).toHaveBeenCalledTimes(2);
    });

    it("shows Home, Control Center, Automations, Actions and Settings tabs", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(makeSession({ role: "keyholder" }));

        render(<Session />);

        expect(await screen.findByRole("tab", { name: "Home" })).toBeInTheDocument();
        expect(screen.getByRole("tab", { name: "Control Center" })).toBeInTheDocument();
        expect(screen.getByRole("tab", { name: "Automations" })).toBeInTheDocument();
        expect(screen.getByRole("tab", { name: "Actions" })).toBeInTheDocument();
        expect(screen.getByRole("tab", { name: "Settings" })).toBeInTheDocument();
        expect(screen.getByText("Puryfi is not linked")).toBeInTheDocument();
    });

    it("shows the PuryFi control center tab", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(
            makeSession({
                role: "keyholder",
                is_online: true,
                has_linked_plugin: true,
            }),
        );
        realtimeStatusMock.mockReturnValue({
            is_online: true,
            has_linked_plugin: true,
            puryfi_version: "0.8.8.0",
            puryfi_username: "alice",
            puryfi_support_tier: null,
            puryfi_enabled: true,
            puryfi_has_lock: false,
        });
        const user = userEvent.setup();

        render(<Session />);

        await user.click(await screen.findByRole("tab", { name: "Control Center" }));

        expect(screen.getByRole("tabpanel", { name: "Control Center" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Disable PuryFi" })).toBeEnabled();
        expect(screen.getByRole("button", { name: "Lock PuryFi" })).toBeEnabled();
        expect(screen.getByRole("button", { name: "Enable PuryFi" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Unlock PuryFi" })).toBeDisabled();
    });

    it("controls PuryFi from the control center tab", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(
            makeSession({
                role: "keyholder",
                is_online: true,
                has_linked_plugin: true,
            }),
        );
        controlPuryfiMock.mockResolvedValue({
            action: "enable",
            status: "success",
            session: makeSession({
                role: "keyholder",
                is_online: true,
                has_linked_plugin: true,
            }),
        });
        const user = userEvent.setup();

        render(<Session />);

        await user.click(await screen.findByRole("tab", { name: "Control Center" }));
        await user.click(screen.getByRole("button", { name: "Enable PuryFi" }));

        await waitFor(() =>
            expect(controlPuryfiMock).toHaveBeenCalledWith(
                "main-token",
                { action: "enable" },
                expect.any(AbortSignal),
            ),
        );
        expect(await screen.findByRole("status")).toHaveTextContent("PuryFi is now enabled.");
    });

    it("shows the executed and queued actions tab", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(makeSession({ role: "keyholder" }));
        const user = userEvent.setup();

        render(<Session />);

        await user.click(await screen.findByRole("tab", { name: "Actions" }));

        expect(screen.getByText("Executed and queued actions")).toBeInTheDocument();
    });

    it("shows the detailed automations tab", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(makeSession());
        const user = userEvent.setup();

        render(<Session />);

        await user.click(await screen.findByRole("tab", { name: "Automations" }));

        expect(screen.getByText("Detailed automations")).toBeInTheDocument();
    });

    it("lets a keyholder save permissions from the settings tab", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(
            makeSession({ role: "keyholder", is_self_lock: false, config: defaultConfig }),
        );
        updateSessionPermissionsMock.mockResolvedValue({
            ...defaultConfig,
            puryfi_permissions: { wearer_can_control: true },
        });
        const user = userEvent.setup();

        render(<Session />);

        await user.click(await screen.findByRole("tab", { name: "Settings" }));

        const control = screen.getByRole("switch", {
            name: "Wearer can control Puryfi",
        });
        expect(control).not.toBeChecked();

        await user.click(control);
        await user.click(screen.getByRole("button", { name: "Save permissions" }));

        await waitFor(() =>
            expect(updateSessionPermissionsMock).toHaveBeenCalledWith(
                "main-token",
                expect.objectContaining({
                    puryfi_permissions: { wearer_can_control: true },
                }),
            ),
        );
        expect(await screen.findByText("Up to date")).toBeInTheDocument();
    });

    it("keeps self-lock permissions read-only", async () => {
        setChasterHash({ mainToken: "main-token" });
        fetchSessionMock.mockResolvedValue(
            makeSession({ role: "wearer", is_self_lock: true }),
        );
        const user = userEvent.setup();

        render(<Session />);

        await user.click(await screen.findByRole("tab", { name: "Settings" }));

        expect(
            screen.getByRole("switch", { name: "Wearer can control Puryfi" }),
        ).toBeDisabled();
        expect(
            screen.queryByRole("button", { name: "Save permissions" }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByText(/fixed for the duration of the lock/),
        ).toBeInTheDocument();
    });
});
