import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { RouteRow } from "@/domain/route-rows";
import { createMemoryAdapter } from "@/storage/memory-adapter";
import { makeEncounterDraft, makeRouteDraft, makeRunDraft } from "@/test/factories";
import { defaultPokeApiRoutes, stubPokeApi } from "@/test/pokeapi-fetch";
import { renderWithProviders } from "@/test/render";

import { RouteResultDialog } from "./route-result-dialog";

async function setup(
  encounter: Parameters<typeof makeEncounterDraft>[2],
  handlers: { onClose?: () => void; onReset?: (row: RouteRow) => void } = {},
) {
  stubPokeApi(defaultPokeApiRoutes);
  const adapter = createMemoryAdapter();
  const run = await adapter.runs.put(makeRunDraft());
  const route = await adapter.routes.put(makeRouteDraft(run.id, { name: "Route 30" }));
  const saved = await adapter.encounters.put(makeEncounterDraft(run.id, route.id, encounter));
  const row: RouteRow = {
    route,
    encounter: saved,
    mon: null,
    status: saved.status === "skipped" ? "skipped" : "missed",
  };
  renderWithProviders(
    <RouteResultDialog
      row={row}
      onClose={handlers.onClose ?? vi.fn()}
      onReset={handlers.onReset ?? vi.fn()}
    />,
    { adapter },
  );
  return { adapter, saved };
}

describe("RouteResultDialog", () => {
  it("shows what was met and the miss reason as selected", async () => {
    await setup({ status: "missed", speciesId: "pidgey", level: 5, missReason: "fled" });

    expect(await screen.findByText("Route 30")).toBeInTheDocument();
    expect(screen.getByText(/L5/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fled" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Knocked out" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("stores a changed reason on save", async () => {
    const onClose = vi.fn();
    const { adapter, saved } = await setup(
      { status: "missed", speciesId: "pidgey", level: 5, missReason: "fled" },
      { onClose },
    );

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Knocked out" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((await adapter.encounters.get(saved.id))?.missReason).toBe("fainted");
  });

  it("lets a legacy miss with no reason be given one", async () => {
    const { adapter, saved } = await setup({ status: "missed", missReason: null });

    expect(screen.getByRole("button", { name: "Fled" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Knocked out" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await userEvent.click(screen.getByRole("button", { name: "Fled" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(async () =>
      expect((await adapter.encounters.get(saved.id))?.missReason).toBe("fled"),
    );
  });

  it("hands the row to onReset from Reset", async () => {
    const onReset = vi.fn<(row: RouteRow) => void>();
    await setup({ status: "missed", missReason: "fled" }, { onReset });

    await userEvent.click(screen.getByRole("button", { name: "Reset" }));

    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onReset.mock.calls[0]![0].route.name).toBe("Route 30");
  });

  it("says a skipped route was skipped, with nothing to edit, and still offers Reset", async () => {
    await setup({ status: "skipped", speciesId: "rattata" });

    expect(await screen.findByText("This route was skipped.")).toBeInTheDocument();
    expect(screen.getByText(/Rattata/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Fled" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset" })).toBeInTheDocument();
  });
});
