import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";

import type { Mon } from "@/domain/types";
import type { StorageAdapter } from "@/storage/adapter";
import { createMemoryAdapter } from "@/storage/memory-adapter";
import { makeMon, makeMonDraft, makeRunDraft } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

import { BoxesScreen, boxedMons } from "./boxes-screen";
import { BOX_VIEW_STORAGE_KEY } from "./use-box-view";

const BOXED = { status: "box", partySlot: null, boxOrder: 0 } as const;
const CHIKORITA = {
  speciesId: "chikorita",
  speciesIdCaught: "chikorita",
  level: 5,
  levelCaught: 5,
};

function mon(id: string, createdAt: string, overrides: Partial<Mon> = {}): Mon {
  return makeMon({ id, createdAt, updatedAt: createdAt, ...overrides });
}

async function seedRun(adapter: StorageAdapter) {
  return adapter.runs.put(makeRunDraft());
}

function renderScreen(adapter: StorageAdapter, runId: string) {
  return renderWithProviders(
    <MemoryRouter initialEntries={[`/runs/${runId}/boxes`]}>
      <Routes>
        <Route path="/runs/:runId/boxes" element={<BoxesScreen />} />
      </Routes>
    </MemoryRouter>,
    { adapter },
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

async function gridNames(): Promise<string[]> {
  const buttons = await screen.findAllByRole("button", { name: /^Edit / });
  return buttons.map((button) => (button.getAttribute("aria-label") ?? "").replace("Edit ", ""));
}

async function openList(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "List" }));
}

async function tableNames(): Promise<string[]> {
  const table = await screen.findByRole("table");
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell").at(1)?.textContent ?? "");
}

describe("boxedMons", () => {
  it("keeps only boxed mons", () => {
    const result = boxedMons([
      mon("party", "2026-09-27T00:00:00.000Z", {
        ...BOXED,
        ...CHIKORITA,
        status: "party",
        partySlot: 0,
        boxOrder: null,
      }),
      mon("boxed", "2026-09-27T00:00:00.000Z", { ...BOXED, ...CHIKORITA }),
      mon("dead", "2026-09-27T00:00:00.000Z", {
        ...BOXED,
        ...CHIKORITA,
        status: "dead",
        boxOrder: null,
      }),
    ]);
    expect(result.map((m) => m.id)).toEqual(["boxed"]);
  });

  it("orders by slot across gaps and fills a null order into the lowest free slot", () => {
    const at = "2026-09-27T00:00:00.000Z";
    const result = boxedMons([
      mon("none", at, { ...BOXED, ...CHIKORITA, boxOrder: null }),
      mon("c", at, { ...BOXED, ...CHIKORITA, boxOrder: 7 }),
      mon("a", at, { ...BOXED, ...CHIKORITA, boxOrder: 0 }),
      mon("b", at, { ...BOXED, ...CHIKORITA, boxOrder: 3 }),
    ]);
    expect(result.map((m) => m.id)).toEqual(["a", "none", "b", "c"]);
  });

  it("gives a shared slot to the earliest catch and moves the rest to free slots", () => {
    const result = boxedMons([
      mon("late", "2026-09-27T00:00:03.000Z", { ...BOXED, ...CHIKORITA, boxOrder: 1 }),
      mon("early", "2026-09-27T00:00:01.000Z", { ...BOXED, ...CHIKORITA, boxOrder: 1 }),
      mon("mid", "2026-09-27T00:00:02.000Z", { ...BOXED, ...CHIKORITA, boxOrder: 1 }),
    ]);
    expect(result.map((m) => m.id)).toEqual(["mid", "early", "late"]);
  });

  it("breaks a tie between null orders by creation time", () => {
    const result = boxedMons([
      mon("late", "2026-09-27T00:00:02.000Z", { ...BOXED, ...CHIKORITA, boxOrder: null }),
      mon("early", "2026-09-27T00:00:01.000Z", { ...BOXED, ...CHIKORITA, boxOrder: null }),
    ]);
    expect(result.map((m) => m.id)).toEqual(["early", "late"]);
  });
});

describe("BoxesScreen", () => {
  it("shows boxed mons in order in the box and party mons in the party row, never dead ones", async () => {
    const adapter = createMemoryAdapter();
    const run = await seedRun(adapter);
    await adapter.mons.put(
      makeMonDraft(run.id, { ...BOXED, ...CHIKORITA, nickname: "Second", boxOrder: 4 }),
    );
    await adapter.mons.put(
      makeMonDraft(run.id, { ...BOXED, ...CHIKORITA, nickname: "First", boxOrder: 1 }),
    );
    await adapter.mons.put(
      makeMonDraft(run.id, {
        ...BOXED,
        ...CHIKORITA,
        nickname: "Partied",
        status: "party",
        partySlot: 0,
        boxOrder: null,
      }),
    );
    await adapter.mons.put(
      makeMonDraft(run.id, {
        ...BOXED,
        ...CHIKORITA,
        nickname: "Gone",
        status: "dead",
        boxOrder: null,
      }),
    );

    renderScreen(adapter, run.id);

    expect(await gridNames()).toEqual(["“Partied”", "“First”", "“Second”"]);
    const boxList = screen.getByRole("list", { name: "Box slots", hidden: true });
    expect(within(boxList).queryByRole("button", { name: "Edit “Partied”" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit “Gone”" })).toBeNull();
    expect(screen.getByText("2 stored")).toBeInTheDocument();
  });

  it("says so when the boxes are empty", async () => {
    const adapter = createMemoryAdapter();
    const run = await seedRun(adapter);

    renderScreen(adapter, run.id);

    expect(await screen.findByText("No one in your boxes yet")).toBeInTheDocument();
    expect(screen.getByText("0 stored")).toBeInTheDocument();
  });

  describe("view toggle", () => {
    async function setup() {
      const adapter = createMemoryAdapter();
      const run = await seedRun(adapter);
      await adapter.mons.put(makeMonDraft(run.id, { ...BOXED, ...CHIKORITA, nickname: "Sprig" }));
      return { adapter, runId: run.id };
    }

    it("starts on grid and switches to list when clicked", async () => {
      const { adapter, runId } = await setup();
      renderScreen(adapter, runId);
      await screen.findByRole("button", { name: "Edit “Sprig”" });

      expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "false");

      fireEvent.click(screen.getByRole("button", { name: "List" }));

      expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "false");
    });

    it("remembers the choice after the screen remounts", async () => {
      const { adapter, runId } = await setup();
      const first = renderScreen(adapter, runId);
      fireEvent.click(await screen.findByRole("button", { name: "List" }));
      first.unmount();

      renderScreen(adapter, runId);

      expect(await screen.findByRole("button", { name: "List" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    it("falls back to grid when the stored value is not a known view", async () => {
      localStorage.setItem(BOX_VIEW_STORAGE_KEY, "banana");
      const { adapter, runId } = await setup();

      renderScreen(adapter, runId);

      expect(await screen.findByRole("button", { name: "Grid" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    it("falls back to grid when storage cannot be read", async () => {
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("blocked");
      });
      const { adapter, runId } = await setup();

      renderScreen(adapter, runId);

      expect(await screen.findByRole("button", { name: "Grid" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    it("still switches view when storage cannot be written", async () => {
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("blocked");
      });
      const errors: unknown[] = [];
      const onError = (event: ErrorEvent) => {
        event.preventDefault();
        errors.push(event.error);
      };
      window.addEventListener("error", onError);
      const { adapter, runId } = await setup();
      renderScreen(adapter, runId);

      fireEvent.click(await screen.findByRole("button", { name: "List" }));
      window.removeEventListener("error", onError);

      expect(errors).toEqual([]);
      expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
    });

    it("lists boxed mons in box order in the list view", async () => {
      const adapter = createMemoryAdapter();
      const run = await seedRun(adapter);
      await adapter.mons.put(
        makeMonDraft(run.id, { ...BOXED, ...CHIKORITA, nickname: "Second", boxOrder: 4 }),
      );
      await adapter.mons.put(
        makeMonDraft(run.id, { ...BOXED, ...CHIKORITA, nickname: "First", boxOrder: 1 }),
      );
      await adapter.mons.put(
        makeMonDraft(run.id, {
          ...BOXED,
          ...CHIKORITA,
          nickname: "Partied",
          status: "party",
          partySlot: 0,
          boxOrder: null,
        }),
      );
      renderScreen(adapter, run.id);

      fireEvent.click(await screen.findByRole("button", { name: "List" }));

      const table = await screen.findByRole("table");
      const names = within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell").at(1)?.textContent);
      expect(names).toEqual(["“First”", "“Second”"]);
      expect(screen.queryByText("Tap a Pokémon to edit it.")).not.toBeInTheDocument();
    });
  });

  describe("sorting and searching", () => {
    async function setup(drafts: Partial<Mon>[]) {
      const adapter = createMemoryAdapter();
      const run = await seedRun(adapter);
      for (const [boxOrder, draft] of drafts.entries()) {
        await adapter.mons.put(
          makeMonDraft(run.id, { ...BOXED, ...CHIKORITA, boxOrder, ...draft }),
        );
      }
      renderScreen(adapter, run.id);
    }

    async function chooseSort(user: ReturnType<typeof userEvent.setup>, label: string) {
      await user.click(await screen.findByRole("combobox", { name: "Sort boxes" }));
      await user.click(await screen.findByRole("option", { name: label }));
    }

    function phoneNames(): string[] {
      const list = screen.getByRole("list");
      return within(list)
        .getAllByRole("listitem")
        .map(
          (item) =>
            within(item)
              .getByRole("button", { name: /^Edit / })
              .getAttribute("aria-label") ?? "",
        );
    }

    it("starts in slot order with nothing sorted", async () => {
      const user = userEvent.setup();
      await setup([
        { nickname: "Low", level: 5 },
        { nickname: "High", level: 9 },
      ]);
      await openList(user);

      expect(await tableNames()).toEqual(["“Low”", "“High”"]);
      expect(screen.getByRole("combobox", { name: "Sort boxes" })).toHaveTextContent(
        "Sort: Caught",
      );
      expect(screen.getByRole("button", { name: "Sort direction: ascending" })).toBeDisabled();
    });

    it("reorders the table when the Lvl header is clicked", async () => {
      const user = userEvent.setup();
      await setup([
        { nickname: "Low", level: 5 },
        { nickname: "High", level: 9 },
        { nickname: "Mid", level: 7 },
      ]);
      await openList(user);

      await user.click(
        within(await screen.findByRole("columnheader", { name: "Lvl" })).getByRole("button"),
      );

      expect(await tableNames()).toEqual(["“Low”", "“Mid”", "“High”"]);
    });

    it("sorts the phone list with the sort control and its direction button", async () => {
      const user = userEvent.setup();
      await setup([
        { nickname: "Low", level: 5 },
        { nickname: "High", level: 9 },
        { nickname: "Mid", level: 7 },
      ]);
      await openList(user);

      await chooseSort(user, "Level");
      expect(phoneNames()).toEqual(["Edit “Low”", "Edit “Mid”", "Edit “High”"]);

      await user.click(screen.getByRole("button", { name: "Sort direction: ascending" }));
      expect(
        screen.getByRole("button", { name: "Sort direction: descending" }),
      ).toBeInTheDocument();
      expect(phoneNames()).toEqual(["Edit “High”", "Edit “Mid”", "Edit “Low”"]);

      await chooseSort(user, "Caught");
      expect(phoneNames()).toEqual(["Edit “Low”", "Edit “High”", "Edit “Mid”"]);
    });

    it("shares one sort between the table and the phone list", async () => {
      const user = userEvent.setup();
      await setup([
        { nickname: "Low", level: 5 },
        { nickname: "High", level: 9 },
      ]);
      await openList(user);

      await user.click(
        within(await screen.findByRole("columnheader", { name: "Lvl" })).getByRole("button"),
      );
      await user.click(
        within(screen.getByRole("columnheader", { name: "Lvl" })).getByRole("button"),
      );

      expect(phoneNames()).toEqual(["Edit “High”", "Edit “Low”"]);
      expect(screen.getByRole("combobox", { name: "Sort boxes" })).toHaveTextContent("Sort: Level");
    });

    it("narrows the table as you type", async () => {
      const user = userEvent.setup();
      await setup([{ nickname: "Sprig" }, { nickname: "Zubb" }, { nickname: "Spark" }]);
      await openList(user);

      await user.type(
        screen.getByRole("textbox", { name: "Search name, species, item or ability" }),
        "sp",
      );

      expect(await tableNames()).toEqual(["“Sprig”", "“Spark”"]);
    });

    it("says nothing matches, and still counts everyone stored", async () => {
      const user = userEvent.setup();
      await setup([{ nickname: "Sprig" }, { nickname: "Zubb" }]);
      await openList(user);

      await user.type(
        screen.getByRole("textbox", { name: "Search name, species, item or ability" }),
        "qq",
      );

      expect(await screen.findByText("No boxed mons match “qq”")).toBeInTheDocument();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
      expect(screen.getByText("2 stored · 0 of 2 shown")).toBeInTheDocument();
      expect(screen.queryByText("No one in your boxes yet")).not.toBeInTheDocument();
    });

    it("brings the rows back when the search is cleared", async () => {
      const user = userEvent.setup();
      await setup([{ nickname: "Sprig" }, { nickname: "Zubb" }]);
      await openList(user);
      await user.type(
        screen.getByRole("textbox", { name: "Search name, species, item or ability" }),
        "qq",
      );

      await user.click(await screen.findByRole("button", { name: "Clear search" }));

      expect(await tableNames()).toEqual(["“Sprig”", "“Zubb”"]);
    });

    it("hides sort and search in grid view and shows them in list view", async () => {
      const user = userEvent.setup();
      await setup([{ nickname: "Sprig" }]);
      await screen.findByRole("button", { name: "Edit “Sprig”" });

      expect(screen.queryByRole("combobox", { name: "Sort boxes" })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("textbox", { name: "Search name, species, item or ability" }),
      ).not.toBeInTheDocument();

      await openList(user);

      expect(screen.getByRole("combobox", { name: "Sort boxes" })).toBeInTheDocument();
      expect(
        screen.getByRole("textbox", { name: "Search name, species, item or ability" }),
      ).toBeInTheDocument();
    });

    it("has no search box for an empty box", async () => {
      const user = userEvent.setup();
      await setup([]);
      await openList(user);

      await screen.findByText("No one in your boxes yet");
      expect(
        screen.queryByRole("textbox", { name: "Search name, species, item or ability" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("filtering", () => {
    async function setup(drafts: Partial<Mon>[]) {
      const adapter = createMemoryAdapter();
      const run = await seedRun(adapter);
      for (const [boxOrder, draft] of drafts.entries()) {
        await adapter.mons.put(
          makeMonDraft(run.id, { ...BOXED, ...CHIKORITA, boxOrder, ...draft }),
        );
      }
      renderScreen(adapter, run.id);
    }

    const SEARCH = "Search name, species, item or ability";
    const GEODUDE = { speciesId: "geodude", speciesIdCaught: "geodude" };

    async function openFilters(user: ReturnType<typeof userEvent.setup>) {
      await user.click(await screen.findByRole("button", { name: /^Filters/ }));
      return screen.findByRole("dialog");
    }

    it("shows no count until a filter is on, then the count and how many are shown", async () => {
      const user = userEvent.setup();
      await setup([
        { nickname: "Held", heldItem: "oran-berry" },
        { nickname: "Bare" },
        { nickname: "Bare2" },
      ]);
      await openList(user);
      expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();
      expect(screen.getByText("3 stored")).toBeInTheDocument();

      const panel = await openFilters(user);
      await user.click(within(panel).getByRole("button", { name: "Holding" }));

      expect(screen.getByRole("button", { name: "Filters · 1" })).toBeInTheDocument();
      expect(screen.getByText("3 stored · 1 of 3 shown")).toBeInTheDocument();
      expect(await tableNames()).toEqual(["“Held”"]);
    });

    it("filters by level range", async () => {
      const user = userEvent.setup();
      await setup([
        { nickname: "Low", level: 5 },
        { nickname: "Mid", level: 15 },
        { nickname: "High", level: 30 },
      ]);
      await openList(user);
      const panel = await openFilters(user);

      await user.type(within(panel).getByLabelText("Min level"), "10");
      await user.type(within(panel).getByLabelText("Max level"), "15");

      expect(await tableNames()).toEqual(["“Mid”"]);
      expect(screen.getByRole("button", { name: "Filters · 1" })).toBeInTheDocument();
    });

    it("filters by type, matching either of a mon's types", async () => {
      const user = userEvent.setup();
      await setup([{ nickname: "Sprig" }, { nickname: "Rocky", ...GEODUDE }]);
      await openList(user);
      const panel = await openFilters(user);

      await user.click(within(panel).getByRole("checkbox", { name: "ground" }));

      expect(await tableNames()).toEqual(["“Rocky”"]);
    });

    it("clears every filter with Clear", async () => {
      const user = userEvent.setup();
      await setup([{ nickname: "Held", heldItem: "oran-berry", level: 9 }, { nickname: "Bare" }]);
      await openList(user);
      const panel = await openFilters(user);
      await user.click(within(panel).getByRole("button", { name: "None" }));
      await user.type(within(panel).getByLabelText("Max level"), "3");
      expect(screen.getByRole("button", { name: "Filters · 2" })).toBeInTheDocument();

      await user.click(within(panel).getByRole("button", { name: "Clear" }));

      expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();
      expect(screen.getByText("2 stored")).toBeInTheDocument();
      expect(within(panel).getByLabelText("Max level")).toHaveValue("");
      expect(within(panel).getByRole("button", { name: "Any" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(within(panel).getByRole("button", { name: "Clear" })).toBeDisabled();
    });

    it("says nothing matches the filters when they hide everyone", async () => {
      const user = userEvent.setup();
      await setup([{ nickname: "Bare" }]);
      await openList(user);
      const panel = await openFilters(user);

      await user.click(within(panel).getByRole("button", { name: "Holding" }));

      expect(await screen.findByText("No boxed mons match the filters")).toBeInTheDocument();
      expect(screen.getByText("1 stored · 0 of 1 shown")).toBeInTheDocument();
    });

    it("keeps the search message when a search is also typed", async () => {
      const user = userEvent.setup();
      await setup([{ nickname: "Bare" }]);
      await openList(user);
      const panel = await openFilters(user);
      await user.click(within(panel).getByRole("button", { name: "Holding" }));
      await user.type(screen.getByRole("textbox", { name: SEARCH }), "zz");

      expect(await screen.findByText("No boxed mons match “zz”")).toBeInTheDocument();
      expect(screen.queryByText("No boxed mons match the filters")).not.toBeInTheDocument();
    });

    it("combines with search", async () => {
      const user = userEvent.setup();
      await setup([
        { nickname: "Sprig", heldItem: "oran-berry" },
        { nickname: "Spark", heldItem: "oran-berry" },
        { nickname: "Sprout" },
      ]);
      await openList(user);
      const panel = await openFilters(user);
      await user.click(within(panel).getByRole("button", { name: "Holding" }));
      await user.type(screen.getByRole("textbox", { name: SEARCH }), "spri");

      expect(await tableNames()).toEqual(["“Sprig”"]);
    });

    it("has no filters button in grid view", async () => {
      await setup([{ nickname: "Sprig" }]);
      await screen.findByRole("button", { name: "Edit “Sprig”" });

      expect(screen.queryByRole("button", { name: /^Filters/ })).not.toBeInTheDocument();
    });
  });

  describe("editing a mon", () => {
    async function setup() {
      const adapter = createMemoryAdapter();
      const run = await seedRun(adapter);
      await adapter.mons.put(
        makeMonDraft(run.id, { ...BOXED, ...CHIKORITA, nickname: "First", boxOrder: 0, level: 7 }),
      );
      await adapter.mons.put(
        makeMonDraft(run.id, { ...BOXED, ...CHIKORITA, nickname: "Second", boxOrder: 1, level: 9 }),
      );
      renderScreen(adapter, run.id);
    }

    it("opens the dialog for the tapped grid card", async () => {
      const user = userEvent.setup();
      await setup();

      await user.click(await screen.findByRole("button", { name: "Edit “Second”" }));

      expect(await screen.findByLabelText("Current level")).toHaveValue("9");
    });

    it("opens the dialog for the tapped list row", async () => {
      const user = userEvent.setup();
      await setup();
      await user.click(await screen.findByRole("button", { name: "List" }));

      const table = await screen.findByRole("table");
      await user.click(within(table).getByRole("button", { name: "Edit “Second”" }));

      expect(await screen.findByLabelText("Current level")).toHaveValue("9");
    });
  });
});
