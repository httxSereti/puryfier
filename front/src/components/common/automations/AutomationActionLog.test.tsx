import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AutomationActionLog from "@/components/common/automations/AutomationActionLog";
import {
    fetchConfigurationActivity,
    fetchSessionActivity,
} from "@/lib/http/automations";
import type {
    AutomationActivitySchema,
    AutomationExecutionSchema,
} from "@/types/api";

vi.mock("@/lib/http/automations", () => ({
    fetchSessionActivity: vi.fn(),
    fetchConfigurationActivity: vi.fn(),
}));

const fetchSessionActivityMock = vi.mocked(fetchSessionActivity);
const fetchConfigurationActivityMock = vi.mocked(fetchConfigurationActivity);

function makeExecution(
    overrides: Partial<AutomationExecutionSchema> = {},
): AutomationExecutionSchema {
    return {
        id: "exec-1",
        session_id: "session-1",
        automation_id: "auto-1",
        automation_name: "Lock on freeze",
        event_id: "event-1",
        event_type: "chaster.lock.frozen",
        status: "queued",
        actions: [
            { type: "puryfi.lock", status: "queued" },
            { type: "puryfi.enable", status: "queued" },
        ],
        error: null,
        started_at: "2026-11-01T12:00:00.000Z",
        finished_at: "2026-11-01T12:00:00.240Z",
        ...overrides,
    };
}

function makeActivity(
    overrides: Partial<AutomationActivitySchema> = {},
): AutomationActivitySchema {
    return {
        session_id: "session-1",
        role: "keyholder",
        executions: [makeExecution()],
        queued_actions: [
            {
                id: "queue-1",
                msg_type: "setState",
                payload: { path: "enabled", value: true },
                created_at: "2026-11-01T12:00:01.000Z",
            },
            {
                id: "queue-2",
                msg_type: "enterLockPassword",
                payload: { secret: "***" },
                created_at: "2026-11-01T12:00:02.000Z",
            },
        ],
        total_executions: 1,
        ...overrides,
    };
}

beforeEach(() => {
    fetchSessionActivityMock.mockReset();
    fetchConfigurationActivityMock.mockReset();
});

describe("AutomationActionLog", () => {
    it("lists queued commands and executed actions", async () => {
        fetchSessionActivityMock.mockResolvedValue(makeActivity());

        render(<AutomationActionLog mainToken="main-token" />);

        expect(
            await screen.findByRole("heading", { name: "Queued actions" }),
        ).toBeInTheDocument();
        expect(screen.getAllByText("Enable PuryFi").length).toBeGreaterThan(0);
        expect(
            screen.getByText("Unlock PuryFi with the stored password"),
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                "Waits for PuryFi to accept the stored lock password.",
            ),
        ).toBeInTheDocument();
        expect(screen.getByText("Lock on freeze")).toBeInTheDocument();
        expect(screen.getAllByText("Queued").length).toBeGreaterThan(0);
        expect(fetchSessionActivityMock).toHaveBeenCalledWith(
            "main-token",
            expect.any(AbortSignal),
        );
    });

    it("shows an empty queue and no executed actions", async () => {
        fetchSessionActivityMock.mockResolvedValue(
            makeActivity({ executions: [], queued_actions: [], total_executions: 0 }),
        );

        render(<AutomationActionLog mainToken="main-token" />);

        expect(
            await screen.findByText(/No queued actions/),
        ).toBeInTheDocument();
        expect(screen.getByText("No runs yet")).toBeInTheDocument();
    });

    it("uses the configuration token when rendered on the config page", async () => {
        fetchConfigurationActivityMock.mockResolvedValue(makeActivity());

        render(
            <AutomationActionLog configurationToken="configuration-token" />,
        );

        expect(
            await screen.findByRole("heading", { name: "Queued actions" }),
        ).toBeInTheDocument();
        expect(fetchConfigurationActivityMock).toHaveBeenCalledWith(
            "configuration-token",
            expect.any(AbortSignal),
        );
    });

    it("retries after a fetch error", async () => {
        fetchSessionActivityMock
            .mockRejectedValueOnce(new Error("Backend offline"))
            .mockResolvedValueOnce(makeActivity());
        const user = userEvent.setup();

        render(<AutomationActionLog mainToken="main-token" />);

        expect(await screen.findByText("Backend offline")).toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Retry" }));

        await waitFor(() =>
            expect(
                screen.getByRole("heading", { name: "Queued actions" }),
            ).toBeInTheDocument(),
        );
        expect(fetchSessionActivityMock).toHaveBeenCalledTimes(2);
    });

    it("caps the execution list note when more runs exist", async () => {
        fetchSessionActivityMock.mockResolvedValue(
            makeActivity({
                executions: [makeExecution()],
                total_executions: 10,
            }),
        );

        render(<AutomationActionLog mainToken="main-token" />);

        expect(
            await screen.findByText("Showing the latest 1 of 10 executions."),
        ).toBeInTheDocument();
    });
});
