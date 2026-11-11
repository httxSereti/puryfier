import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PuryfiWblistEditor from "@/components/common/sessions/PuryfiWblistEditor";
import { updatePuryfiWblist } from "@/lib/http/session";
import type { PuryfiWblistConfigurationSchema } from "@/types/api";

vi.mock("@/lib/http/session", () => ({
    updatePuryfiWblist: vi.fn(),
}));

const updatePuryfiWblistMock = vi.mocked(updatePuryfiWblist);

const configuration: PuryfiWblistConfigurationSchema = {
    mode: "whitelist",
    whitelist: [{ mode: "text", value: "allowed.example" }],
    blacklist: [{ mode: "regex", value: "spam" }],
};

function renderEditor(
    overrides: Partial<Parameters<typeof PuryfiWblistEditor>[0]> = {},
) {
    return render(
        <PuryfiWblistEditor
            configuration={configuration}
            canControl
            isLinked
            isOnline
            mainToken="main-token"
            {...overrides}
        />,
    );
}

beforeEach(() => {
    updatePuryfiWblistMock.mockReset();
});

describe("PuryfiWblistEditor", () => {
    it("shows the live configuration", () => {
        renderEditor();

        expect(screen.getByLabelText("Filter mode")).toHaveValue("whitelist");
        expect(screen.getByLabelText("Whitelist entry 1 value")).toHaveValue(
            "allowed.example",
        );
        expect(screen.getByLabelText("Blacklist entry 1 value")).toHaveValue(
            "spam",
        );
        expect(screen.getByLabelText("Blacklist entry 1 type")).toHaveValue(
            "regex",
        );
    });

    it("applies the complete configuration after edits", async () => {
        const applied: PuryfiWblistConfigurationSchema = {
            mode: "blacklist",
            whitelist: [{ mode: "text", value: "allowed.example" }],
            blacklist: [{ mode: "regex", value: "spam" }, { mode: "text", value: "ads" }],
        };
        updatePuryfiWblistMock.mockResolvedValue({
            status: "success",
            configuration: applied,
        });
        const user = userEvent.setup();

        renderEditor();

        await user.selectOptions(screen.getByLabelText("Filter mode"), "blacklist");
        await user.click(screen.getByRole("button", { name: "Add blacklist entry" }));

        const valueInput = screen.getByLabelText("Blacklist entry 2 value");
        await user.type(valueInput, "ads");
        await user.click(
            screen.getByRole("button", { name: "Apply whitelist and blacklist" }),
        );

        await waitFor(() =>
            expect(updatePuryfiWblistMock).toHaveBeenCalledWith(
                "main-token",
                applied,
                expect.any(AbortSignal),
            ),
        );
        expect(await screen.findByRole("status")).toHaveTextContent(
            "configuration applied to PuryFi",
        );
    });

    it("removes an entry from the configuration", async () => {
        const applied: PuryfiWblistConfigurationSchema = {
            mode: "whitelist",
            whitelist: [{ mode: "text", value: "allowed.example" }],
            blacklist: [],
        };
        updatePuryfiWblistMock.mockResolvedValue({
            status: "success",
            configuration: applied,
        });
        const user = userEvent.setup();

        renderEditor();

        await user.click(
            screen.getByRole("button", { name: "Remove blacklist entry 1" }),
        );
        await user.click(
            screen.getByRole("button", { name: "Apply whitelist and blacklist" }),
        );

        await waitFor(() =>
            expect(updatePuryfiWblistMock).toHaveBeenCalledWith(
                "main-token",
                applied,
                expect.any(AbortSignal),
            ),
        );
    });

    it("keeps unsaved edits when a new live configuration arrives", async () => {
        const user = userEvent.setup();
        const { rerender } = renderEditor();

        const input = screen.getByLabelText("Whitelist entry 1 value");
        await user.clear(input);
        await user.type(input, "draft.example");

        rerender(
            <PuryfiWblistEditor
                configuration={{ ...configuration, blacklist: [] }}
                canControl
                isLinked
                isOnline
                mainToken="main-token"
            />,
        );

        expect(screen.getByLabelText("Whitelist entry 1 value")).toHaveValue(
            "draft.example",
        );
        // The draft keeps the whole configuration the user started from.
        expect(screen.getByLabelText("Blacklist entry 1 value")).toHaveValue(
            "spam",
        );
    });

    it("blocks the apply while an entry is empty", async () => {
        const user = userEvent.setup();

        renderEditor();

        await user.click(
            screen.getByRole("button", { name: "Add whitelist entry" }),
        );

        expect(screen.getByText("Whitelist entry 2 cannot be empty.")).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Apply whitelist and blacklist" }),
        ).toBeDisabled();
    });

    it("reports a queued update", async () => {
        updatePuryfiWblistMock.mockResolvedValue({
            status: "queued",
            configuration: { ...configuration, mode: "blacklist" },
        });
        const user = userEvent.setup();

        renderEditor();

        await user.selectOptions(screen.getByLabelText("Filter mode"), "blacklist");
        await user.click(
            screen.getByRole("button", { name: "Apply whitelist and blacklist" }),
        );

        expect(await screen.findByRole("status")).toHaveTextContent(
            "Configuration queued",
        );
    });

    it("keeps the filters read-only while PuryFi is offline", () => {
        renderEditor({ isOnline: false });

        expect(screen.getByText(/PuryFi is offline/)).toBeInTheDocument();
        expect(
            screen.queryByRole("button", { name: "Apply whitelist and blacklist" }),
        ).not.toBeInTheDocument();
    });

    it("waits for the live configuration before editing", () => {
        renderEditor({ configuration: null });

        expect(
            screen.getByText(/has not shared its live filter configuration/),
        ).toBeInTheDocument();
    });

    it("hides the editor without the control permission", () => {
        renderEditor({ canControl: false });

        expect(
            screen.getByText(/has not allowed you to control PuryFi/),
        ).toBeInTheDocument();
    });
});
