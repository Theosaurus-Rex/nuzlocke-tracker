/**
 * Covers `route-table.tsx` in isolation, built directly from `buildRouteRows` fixtures rather
 * than through the storage layer, so each case can hand-pick the exact combination of route,
 * encounter and mon it needs.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { firered } from "@/game/data/frlg";
import { buildRouteRows, type RouteRow } from "@/domain/route-rows";
import type { Encounter, Mon, Route } from "@/domain/types";
import type { GameData } from "@/game/types";
import { makeEncounter, makeMon, makeRoute } from "@/test/factories";

import { RouteTable } from "./route-table";

const HEARTGOLD_GENERATION = 4;

function renderTable(input: {
  routes: Route[];
  encounters: Encounter[];
  mons: Mon[];
  game?: GameData;
  onDelete?: (route: Route) => void;
  onLogEncounter?: (route: Route) => void;
  onEditMon?: (route: Route, mon: Mon) => void;
  onResetEncounter?: (row: ReturnType<typeof buildRouteRows>[number]) => void;
  onViewRow?: (row: ReturnType<typeof buildRouteRows>[number]) => void;
}) {
  const rows = buildRouteRows({
    routes: input.routes,
    encounters: input.encounters,
    mons: input.mons,
  });

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={client}>
      <RouteTable
        rows={rows}
        encounters={input.encounters}
        generation={HEARTGOLD_GENERATION}
        game={input.game}
        onDelete={input.onDelete ?? vi.fn()}
        deletePending={false}
        onLogEncounter={input.onLogEncounter ?? vi.fn()}
        onEditMon={input.onEditMon ?? vi.fn()}
        onResetEncounter={input.onResetEncounter ?? vi.fn()}
        onViewRow={input.onViewRow ?? vi.fn()}
      />
    </QueryClientProvider>,
  );
}

describe("RouteTable", () => {
  it("shows the caught mon's current species sprite", async () => {
    const route = makeRoute();
    const encounter = makeEncounter({ status: "caught", speciesId: "bellsprout", monId: "mon-1" });
    const mon = makeMon({ id: "mon-1", speciesId: "victreebel", speciesIdCaught: "bellsprout" });
    const { container } = renderTable({ routes: [route], encounters: [encounter], mons: [mon] });
    await waitFor(() =>
      expect(container.querySelector('img[src="https://sprites.test/icon/71.png"]')).not.toBeNull(),
    );
  });

  it("fades the sprite on a missed row", async () => {
    const route = makeRoute();
    const encounter = makeEncounter({ status: "missed", speciesId: "chikorita" });
    const { container } = renderTable({ routes: [route], encounters: [encounter], mons: [] });
    const img = await waitFor(() => {
      const found = container.querySelector('img[src="https://sprites.test/icon/152.png"]');
      if (found === null) throw new Error("no sprite yet");
      return found;
    });
    expect(img).toHaveClass("opacity-50");
  });

  it("fades the sprite on a fainted row", async () => {
    const route = makeRoute();
    const encounter = makeEncounter({ status: "caught", speciesId: "chikorita", monId: "mon-1" });
    const mon = makeMon({ id: "mon-1", speciesId: "chikorita", status: "dead", partySlot: null });
    const { container } = renderTable({ routes: [route], encounters: [encounter], mons: [mon] });
    const img = await waitFor(() => {
      const found = container.querySelector('img[src="https://sprites.test/icon/152.png"]');
      if (found === null) throw new Error("no sprite yet");
      return found;
    });
    expect(img).toHaveClass("opacity-50");
  });

  it("does not fade the sprite on a caught row", async () => {
    const route = makeRoute();
    const encounter = makeEncounter({ status: "caught", speciesId: "chikorita", monId: "mon-1" });
    const { container } = renderTable({
      routes: [route],
      encounters: [encounter],
      mons: [makeMon({ id: "mon-1", speciesId: "chikorita" })],
    });
    const img = await waitFor(() => {
      const found = container.querySelector('img[src="https://sprites.test/icon/152.png"]');
      if (found === null) throw new Error("no sprite yet");
      return found;
    });
    expect(img).not.toHaveClass("opacity-50");
  });

  it("shows no sprite on a not-encountered row", () => {
    const { container } = renderTable({ routes: [makeRoute()], encounters: [], mons: [] });
    expect(container.querySelector("img, [data-sprite='placeholder']")).toBeNull();
  });

  it("renders one row per route with the four column headers", () => {
    const routes = [
      makeRoute({ id: "route-1", name: "New Bark Town" }),
      makeRoute({ id: "route-2", name: "Route 29" }),
    ];

    renderTable({ routes, encounters: [], mons: [] });

    expect(screen.getByRole("columnheader", { name: "Route" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Encounter" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Type" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Lvl" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Status" })).toBeInTheDocument();

    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(routes.length + 1);
  });

  it.each([
    ["not-encountered" as const, "log", []],
    ["open" as const, "log", [makeEncounter({ routeId: "route-1", status: "open" })]],
    ["missed" as const, "missed", [makeEncounter({ routeId: "route-1", status: "missed" })]],
    ["skipped" as const, "skipped", [makeEncounter({ routeId: "route-1", status: "skipped" })]],
  ])("renders the %s row's chip as %s", (_status, expectedLabel, encounters) => {
    const routes = [makeRoute({ id: "route-1" })];

    renderTable({ routes, encounters, mons: [] });

    const row = screen.getAllByRole("row")[1]!;
    const cells = within(row).getAllByRole("cell");
    const statusCell = cells[cells.length - 2]!;

    expect(within(statusCell).getByText(expectedLabel)).toBeInTheDocument();
  });

  it("shows the party chip for a caught encounter whose mon is in the party", () => {
    const routes = [makeRoute({ id: "route-1" })];
    const encounters = [
      makeEncounter({ id: "encounter-1", routeId: "route-1", status: "caught", monId: "mon-1" }),
    ];
    const mons = [makeMon({ id: "mon-1", status: "party" })];

    renderTable({ routes, encounters, mons });

    expect(screen.getByText("party")).toBeInTheDocument();
    expect(screen.queryByText("fainted")).not.toBeInTheDocument();
  });

  it("shows the boxed chip for a caught encounter whose mon is in a box", () => {
    const routes = [makeRoute({ id: "route-1" })];
    const encounters = [
      makeEncounter({ id: "encounter-1", routeId: "route-1", status: "caught", monId: "mon-1" }),
    ];
    const mons = [makeMon({ id: "mon-1", status: "box" })];

    renderTable({ routes, encounters, mons });

    expect(screen.getByText("boxed")).toBeInTheDocument();
    expect(screen.queryByText("party")).not.toBeInTheDocument();
  });

  it("shows the fainted chip, not party or boxed, for a caught encounter whose mon has died", () => {
    const routes = [makeRoute({ id: "route-1" })];
    const encounters = [
      makeEncounter({ id: "encounter-1", routeId: "route-1", status: "caught", monId: "mon-1" }),
    ];
    const mons = [makeMon({ id: "mon-1", status: "dead" })];

    // The fixture's own encounter status is "caught": only the mon's death flips the chip, so a
    // naive render of `encounter.status` would show "party" here and this assertion would fail.
    expect(encounters[0]?.status).toBe("caught");

    renderTable({ routes, encounters, mons });

    expect(screen.getByText("fainted")).toBeInTheDocument();
    expect(screen.queryByText("party")).not.toBeInTheDocument();
    expect(screen.queryByText("boxed")).not.toBeInTheDocument();
  });

  it("shows the species display name and nickname for a caught mon", () => {
    const routes = [makeRoute({ id: "route-1" })];
    const encounters = [
      makeEncounter({ id: "encounter-1", routeId: "route-1", status: "caught", monId: "mon-1" }),
    ];
    const mons = [makeMon({ id: "mon-1", speciesId: "chikorita", nickname: "Scout" })];

    renderTable({ routes, encounters, mons });

    const row = screen.getAllByRole("row")[1]!;
    expect(within(row).getByText("Chikorita")).toBeInTheDocument();
    expect(row.textContent).toContain("“Scout”");
  });

  it("shows the species display name for a missed encounter with no mon", () => {
    const routes = [makeRoute({ id: "route-1" })];
    const encounters = [
      makeEncounter({
        id: "encounter-1",
        routeId: "route-1",
        status: "missed",
        speciesId: "geodude",
      }),
    ];

    renderTable({ routes, encounters, mons: [] });

    expect(screen.getByText("Geodude")).toBeInTheDocument();
  });

  it.each([
    ["fainted" as const, "knocked out"],
    ["fled" as const, "fled"],
  ])("says a missed encounter %s on its row", (missReason, text) => {
    const routes = [makeRoute({ id: "route-1" })];
    const encounters = [
      makeEncounter({
        routeId: "route-1",
        status: "missed",
        speciesId: "geodude",
        missReason,
      }),
    ];

    renderTable({ routes, encounters, mons: [] });

    expect(screen.getAllByRole("row")[1]).toHaveTextContent(new RegExp(`Geodude.*${text}`));
  });

  it("shows no reason on a missed row logged before reasons existed", () => {
    const routes = [makeRoute({ id: "route-1" })];
    const encounters = [
      makeEncounter({
        routeId: "route-1",
        status: "missed",
        speciesId: "geodude",
        missReason: null,
      }),
    ];

    renderTable({ routes, encounters, mons: [] });

    expect(screen.getAllByRole("row")[1]).toHaveTextContent("Geodude");
    expect(screen.getAllByRole("row")[1]).not.toHaveTextContent(/fled|knocked out/i);
  });

  it("names the reason on a missed row with no species", () => {
    const routes = [makeRoute({ id: "route-1" })];
    const encounters = [
      makeEncounter({
        routeId: "route-1",
        status: "missed",
        speciesId: null,
        missReason: "fainted",
      }),
    ];

    renderTable({ routes, encounters, mons: [] });

    expect(screen.getAllByRole("row")[1]).toHaveTextContent("Knocked out");
  });

  it("prefers the mon's level over the encounter's level", () => {
    const routes = [makeRoute({ id: "route-1" })];
    const encounters = [
      makeEncounter({
        id: "encounter-1",
        routeId: "route-1",
        status: "caught",
        monId: "mon-1",
        level: 3,
      }),
    ];
    const mons = [makeMon({ id: "mon-1", level: 12 })];

    // The encounter's own level disagrees with the mon's, so a cell that read `encounter.level`
    // first would render "3" here and this assertion would fail.
    expect(encounters[0]?.level).toBe(3);

    renderTable({ routes, encounters, mons });

    const row = screen.getAllByRole("row")[1]!;
    expect(within(row).getByText("12")).toBeInTheDocument();
    expect(within(row).queryByText("3")).not.toBeInTheDocument();
  });

  it("renders an em dash for a route with no level on either the mon or the encounter", () => {
    const routes = [makeRoute({ id: "route-1" })];

    renderTable({ routes, encounters: [], mons: [] });

    const row = screen.getAllByRole("row")[1]!;
    expect(within(row).getByText("—")).toBeInTheDocument();
  });

  it("exposes a delete control for a deletable custom route", async () => {
    const route = makeRoute({ id: "route-1", isCustom: true, name: "Route 1" });
    const onDelete = vi.fn();

    renderTable({ routes: [route], encounters: [], mons: [], onDelete });

    await userEvent.click(screen.getByRole("button", { name: "Delete Route 1" }));

    expect(onDelete).toHaveBeenCalledWith(route);
  });

  it("puts the end icon in the row's last cell", () => {
    const route = makeRoute({ id: "route-1", isCustom: true, name: "Route 1" });

    renderTable({ routes: [route], encounters: [], mons: [] });

    const row = screen.getAllByRole("row")[1]!;
    const cells = within(row).getAllByRole("cell");
    const lastCell = cells[cells.length - 1]!;

    expect(within(lastCell).getByRole("button", { name: "Delete Route 1" })).toBeInTheDocument();
  });

  it("shows no delete control for a seeded, non-custom route", () => {
    const route = makeRoute({ id: "route-1", isCustom: false, name: "Route 1" });

    renderTable({ routes: [route], encounters: [], mons: [] });

    expect(screen.queryByRole("button", { name: "Delete Route 1" })).not.toBeInTheDocument();
  });

  it("shows a log control for a not-encountered route, which calls onLogEncounter with it", async () => {
    const route = makeRoute({ id: "route-1" });
    const onLogEncounter = vi.fn();

    renderTable({ routes: [route], encounters: [], mons: [], onLogEncounter });

    await userEvent.click(screen.getByRole("button", { name: "Log encounter" }));

    expect(onLogEncounter).toHaveBeenCalledWith(route);
    expect(onLogEncounter).toHaveBeenCalledTimes(1);
  });

  it("logs a not-encountered route exactly once when the name button is clicked", async () => {
    const route = makeRoute({ id: "route-1", name: "Route 1" });
    const onLogEncounter = vi.fn();

    renderTable({ routes: [route], encounters: [], mons: [], onLogEncounter });

    await userEvent.click(screen.getByRole("button", { name: "Log Route 1" }));

    expect(onLogEncounter).toHaveBeenCalledWith(route);
    expect(onLogEncounter).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["open" as const, [makeEncounter({ routeId: "route-1", status: "open" })], []],
    ["missed" as const, [makeEncounter({ routeId: "route-1", status: "missed" })], []],
    ["skipped" as const, [makeEncounter({ routeId: "route-1", status: "skipped" })], []],
    [
      "caught" as const,
      [makeEncounter({ routeId: "route-1", status: "caught", monId: "mon-1" })],
      [makeMon({ id: "mon-1", status: "party" })],
    ],
    [
      "dead" as const,
      [makeEncounter({ routeId: "route-1", status: "caught", monId: "mon-1" })],
      [makeMon({ id: "mon-1", status: "dead" })],
    ],
  ])("shows no log control for a %s route", (_status, encounters, mons) => {
    const routes = [makeRoute({ id: "route-1" })];

    renderTable({ routes, encounters, mons });

    expect(screen.queryByRole("button", { name: "Log encounter" })).not.toBeInTheDocument();
  });

  it.each([
    ["caught" as const, "party" as const],
    ["dead" as const, "dead" as const],
  ])(
    "opens a %s row by clicking the route name button, calling onEditMon with the route and mon",
    async (_status, monStatus) => {
      const route = makeRoute({ id: "route-1", name: "Route 1" });
      const encounters = [
        makeEncounter({ id: "encounter-1", routeId: "route-1", status: "caught", monId: "mon-1" }),
      ];
      const mon = makeMon({ id: "mon-1", status: monStatus });
      const onEditMon = vi.fn();

      renderTable({ routes: [route], encounters, mons: [mon], onEditMon });

      await userEvent.click(screen.getByRole("button", { name: "Open Route 1" }));

      expect(onEditMon).toHaveBeenCalledWith(route, mon);
    },
  );

  it.each([
    ["caught" as const, "party" as const],
    ["dead" as const, "dead" as const],
  ])("opens a %s row by clicking anywhere in the row", async (_status, monStatus) => {
    const route = makeRoute({ id: "route-1", name: "Route 1" });
    const encounters = [
      makeEncounter({ id: "encounter-1", routeId: "route-1", status: "caught", monId: "mon-1" }),
    ];
    const mon = makeMon({ id: "mon-1", status: monStatus });
    const onEditMon = vi.fn();

    renderTable({ routes: [route], encounters, mons: [mon], onEditMon });

    await userEvent.click(screen.getAllByRole("row")[1]!);

    expect(onEditMon).toHaveBeenCalledWith(route, mon);
  });

  it("shows a name button for a dead row", () => {
    const routes = [makeRoute({ id: "route-1", name: "Route 1" })];
    const encounters = [
      makeEncounter({ id: "encounter-1", routeId: "route-1", status: "caught", monId: "mon-1" }),
    ];
    const mons = [makeMon({ id: "mon-1", status: "dead" })];

    renderTable({ routes, encounters, mons });

    expect(screen.getByRole("button", { name: "Open Route 1" })).toBeInTheDocument();
  });

  it("shows no open control for a not-encountered route, only a log control", () => {
    const routes = [makeRoute({ id: "route-1", name: "Route 1" })];

    renderTable({ routes, encounters: [], mons: [] });

    expect(screen.queryByRole("button", { name: "Open Route 1" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log Route 1" })).toBeInTheDocument();
  });

  it.each([
    ["missed" as const, [makeEncounter({ routeId: "route-1", status: "missed" })], []],
    ["skipped" as const, [makeEncounter({ routeId: "route-1", status: "skipped" })], []],
  ])("opens the view of a %s row by its name button", async (_status, encounters, mons) => {
    const route = makeRoute({ id: "route-1", name: "Route 1" });
    const onViewRow = vi.fn<(row: RouteRow) => void>();
    const onEditMon = vi.fn();

    renderTable({ routes: [route], encounters, mons, onViewRow, onEditMon });

    await userEvent.click(screen.getByRole("button", { name: "Open Route 1" }));

    expect(onViewRow).toHaveBeenCalledTimes(1);
    expect(onViewRow.mock.calls[0]![0].route).toEqual(route);
    expect(onEditMon).not.toHaveBeenCalled();
  });

  it.each([
    ["missed" as const, [makeEncounter({ routeId: "route-1", status: "missed" })], []],
    ["skipped" as const, [makeEncounter({ routeId: "route-1", status: "skipped" })], []],
  ])("opens the view of a %s row by tapping anywhere on it", async (_status, encounters, mons) => {
    const route = makeRoute({ id: "route-1", name: "Route 1" });
    const onViewRow = vi.fn<(row: RouteRow) => void>();

    renderTable({ routes: [route], encounters, mons, onViewRow });

    await userEvent.click(screen.getAllByRole("row")[1]!);

    expect(onViewRow).toHaveBeenCalledTimes(1);
  });

  it("clicking Reset on a missed row resets and does not open the view", async () => {
    const route = makeRoute({ id: "route-1", name: "Route 1" });
    const encounters = [makeEncounter({ routeId: "route-1", status: "missed" })];
    const onViewRow = vi.fn<(row: RouteRow) => void>();
    const onResetEncounter = vi.fn();

    renderTable({ routes: [route], encounters, mons: [], onViewRow, onResetEncounter });

    await userEvent.click(screen.getByRole("button", { name: "Reset Route 1" }));

    expect(onResetEncounter).toHaveBeenCalledTimes(1);
    expect(onViewRow).not.toHaveBeenCalled();
  });

  it("clicking Reset calls onResetEncounter and not onEditMon", async () => {
    const route = makeRoute({ id: "route-1", name: "Route 1" });
    const encounters = [
      makeEncounter({ id: "encounter-1", routeId: "route-1", status: "caught", monId: "mon-1" }),
    ];
    const mon = makeMon({ id: "mon-1", status: "party" });
    const onEditMon = vi.fn();
    const onResetEncounter = vi.fn();

    renderTable({ routes: [route], encounters, mons: [mon], onEditMon, onResetEncounter });

    await userEvent.click(screen.getByRole("button", { name: "Reset Route 1" }));

    expect(onResetEncounter).toHaveBeenCalledTimes(1);
    expect(onEditMon).not.toHaveBeenCalled();
  });
});

describe("RouteTable encounter cell", () => {
  it("does not claim a missed encounter was never encountered", () => {
    const routes = [makeRoute({ id: "route-1", name: "Route 29" })];
    const encounters = [
      makeEncounter({ id: "encounter-1", routeId: "route-1", status: "missed", speciesId: null }),
    ];

    renderTable({ routes, encounters, mons: [] });

    const row = screen.getByText("Route 29").closest("tr") as HTMLElement;
    expect(within(row).getByText("missed")).toBeInTheDocument();
    expect(within(row).queryByText("not encountered")).not.toBeInTheDocument();
  });

  it("says not encountered in the encounter cell when the route has no encounter at all", () => {
    const routes = [makeRoute({ id: "route-1", name: "Route 29" })];

    renderTable({ routes, encounters: [], mons: [] });

    const row = screen.getByText("Route 29").closest("tr") as HTMLElement;
    expect(within(row).getAllByRole("cell")[1]).toHaveTextContent("not encountered yet");
  });

  it("shows a Gift chip for a flagged route, looked up by game route id", () => {
    const route = makeRoute({ name: "Renamed", gameRouteId: "silph-co" });
    renderTable({ routes: [route], encounters: [], mons: [], game: firered });
    expect(screen.getByText("Gift")).toBeInTheDocument();
    expect(screen.getByText("Renamed")).toBeInTheDocument();
  });

  it("shows no chip for an unflagged route", () => {
    const route = makeRoute({ gameRouteId: "route-1" });
    renderTable({ routes: [route], encounters: [], mons: [], game: firered });
    expect(screen.queryByText("Gift")).not.toBeInTheDocument();
    expect(screen.queryByText("Static")).not.toBeInTheDocument();
  });

  it("shows no chip for a custom route, even with a flagged game route id", () => {
    const route = makeRoute({ isCustom: true, gameRouteId: "silph-co" });
    renderTable({ routes: [route], encounters: [], mons: [], game: firered });
    expect(screen.queryByText("Gift")).not.toBeInTheDocument();
  });

  it("shows no chip for a game route id the game does not have", () => {
    const route = makeRoute({ gameRouteId: "nowhere" });
    renderTable({ routes: [route], encounters: [], mons: [], game: firered });
    expect(screen.queryByText("Gift")).not.toBeInTheDocument();
  });
});
