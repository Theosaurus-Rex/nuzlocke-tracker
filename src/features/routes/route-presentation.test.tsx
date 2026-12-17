/**
 * Covers the pure helpers in `route-presentation.tsx` directly, once, so `route-table.test.tsx`
 * and `route-card-list.test.tsx` don't each need to prove the same mapping when rendering it.
 */

import { describe, expect, it } from "vitest";

import { buildBonusRows, buildRouteRows, type BonusRow, type RouteRow } from "@/domain/route-rows";
import { summariseRun } from "@/domain/derive";
import { makeEncounter, makeMon, makeRoute } from "@/test/factories";

import type { Mon } from "@/domain/types";
import type { Type } from "@/game/types";

import {
  chipForBonusMon,
  chipForRouteRow,
  filterBonusRows,
  filterRouteRows,
  searchBonusRows,
  routeBucket,
  type RouteFilterBucket,
  rowSpeciesId,
  searchRouteRows,
  summariseRouteRows,
} from "./route-presentation";

function makeRow(overrides: Partial<RouteRow> = {}): RouteRow {
  return {
    route: makeRoute(),
    encounter: null,
    mon: null,
    status: "not-encountered",
    ...overrides,
  };
}

describe("chipForRouteRow", () => {
  it("maps not-encountered and open to the log chip", () => {
    expect(chipForRouteRow(makeRow({ status: "not-encountered" })).status).toBe("log");
    expect(
      chipForRouteRow(makeRow({ status: "open", encounter: makeEncounter({ status: "open" }) }))
        .status,
    ).toBe("log");
  });

  it("maps missed to the missed chip", () => {
    expect(chipForRouteRow(makeRow({ status: "missed" })).status).toBe("missed");
  });

  it("maps dead to the fainted chip", () => {
    expect(chipForRouteRow(makeRow({ status: "dead" })).status).toBe("fainted");
  });

  it("maps skipped to the grid chip, labelled skipped rather than the generic clause text", () => {
    const chip = chipForRouteRow(makeRow({ status: "skipped" }));
    expect(chip.status).toBe("clause");
    expect(chip.label).toBe("skipped");
  });

  it("maps a caught row with a party mon to the party chip, not the generic caught chip", () => {
    const chip = chipForRouteRow(makeRow({ status: "caught", mon: makeMon({ status: "party" }) }));
    expect(chip.status).toBe("party");
  });

  it("maps a caught row with a boxed mon to the boxed chip", () => {
    const chip = chipForRouteRow(makeRow({ status: "caught", mon: makeMon({ status: "box" }) }));
    expect(chip.status).toBe("boxed");
  });

  it("falls back to the generic caught chip when a caught row's mon can't be found", () => {
    const chip = chipForRouteRow(makeRow({ status: "caught", mon: null }));
    expect(chip.status).toBe("caught");
  });
});

describe("rowSpeciesId", () => {
  it("returns the mon's species when one is caught", () => {
    const row = makeRow({ status: "caught", mon: makeMon({ speciesId: "clefairy" }) });
    expect(rowSpeciesId(row)).toBe("clefairy");
  });

  it("falls back to the encounter's species when there is no mon yet", () => {
    const row = makeRow({
      status: "missed",
      encounter: makeEncounter({ status: "missed", speciesId: "geodude" }),
    });
    expect(rowSpeciesId(row)).toBe("geodude");
  });

  it("returns null when neither a mon nor an encounter names a species", () => {
    expect(rowSpeciesId(makeRow({ status: "not-encountered" }))).toBeNull();
  });
});

describe("routeBucket and summariseRouteRows", () => {
  it("buckets every RouteRowStatus", () => {
    expect(routeBucket(makeRow({ status: "not-encountered" }))).toBe("pending");
    expect(routeBucket(makeRow({ status: "open" }))).toBe("pending");
    expect(routeBucket(makeRow({ status: "caught" }))).toBe("caught");
    expect(routeBucket(makeRow({ status: "missed" }))).toBe("missed");
    expect(routeBucket(makeRow({ status: "skipped" }))).toBe("skipped");
    expect(routeBucket(makeRow({ status: "dead" }))).toBe("fainted");
  });

  it("tallies each bucket and derives covered from the total minus pending", () => {
    const rows = [
      makeRow({ route: makeRoute({ id: "r1" }), status: "caught" }),
      makeRow({ route: makeRoute({ id: "r2" }), status: "caught" }),
      makeRow({ route: makeRoute({ id: "r3" }), status: "missed" }),
      makeRow({ route: makeRoute({ id: "r4" }), status: "dead" }),
      makeRow({ route: makeRoute({ id: "r5" }), status: "skipped" }),
      makeRow({ route: makeRoute({ id: "r6" }), status: "not-encountered" }),
      makeRow({ route: makeRoute({ id: "r7" }), status: "open" }),
    ];

    const summary = summariseRouteRows(rows);

    expect(summary).toEqual({
      caught: 2,
      missed: 1,
      fainted: 1,
      pending: 2,
      skipped: 1,
      covered: 5,
      total: 7,
    });
  });
});

describe("missed and skipped counters", () => {
  const rows = [
    makeRow({ route: makeRoute({ id: "r1" }), status: "missed" }),
    makeRow({ route: makeRoute({ id: "r2" }), status: "skipped" }),
    makeRow({ route: makeRoute({ id: "r3" }), status: "not-encountered", blocked: true }),
    makeRow({ route: makeRoute({ id: "r4" }), status: "open" }),
  ];

  it("keeps a missed route out of pending and counts blocked routes as skipped", () => {
    expect(summariseRouteRows(rows)).toMatchObject({ missed: 1, skipped: 2, pending: 1 });
  });

  it("counts skipped and missed as covered, so covered and total are unchanged", () => {
    expect(summariseRouteRows(rows)).toMatchObject({ covered: 3, total: 4 });
  });
});

describe("filterRouteRows", () => {
  const rows = [
    makeRow({ route: makeRoute({ id: "r1" }), status: "caught" }),
    makeRow({ route: makeRoute({ id: "r2" }), status: "missed" }),
    makeRow({ route: makeRoute({ id: "r3" }), status: "dead" }),
    makeRow({ route: makeRoute({ id: "r4" }), status: "not-encountered" }),
    makeRow({ route: makeRoute({ id: "r5" }), status: "skipped" }),
  ];
  const noTypes = new Set<Type>();
  const noBuckets = new Set<RouteFilterBucket>();
  const unknownTypes = () => undefined;
  const ids = (list: readonly RouteRow[]) => list.map((row) => row.route.id);

  it("returns every row, unfiltered, when no bucket is active", () => {
    expect(
      filterRouteRows(rows, { buckets: noBuckets, types: noTypes }, unknownTypes),
    ).toHaveLength(5);
  });

  it("keeps only rows in an active bucket and hides skipped rows", () => {
    const filtered = filterRouteRows(
      rows,
      { buckets: new Set(["caught"]), types: noTypes },
      unknownTypes,
    );

    expect(ids(filtered)).toEqual(["r1"]);
  });

  it("shows only skipped rows when skipped alone is selected", () => {
    const filtered = filterRouteRows(
      rows,
      { buckets: new Set(["skipped"]), types: noTypes },
      unknownTypes,
    );

    expect(ids(filtered)).toEqual(["r5"]);
  });

  it("shows skipped rows alongside another selected bucket", () => {
    const filtered = filterRouteRows(
      rows,
      { buckets: new Set(["missed", "skipped"]), types: noTypes },
      unknownTypes,
    );

    expect(ids(filtered)).toEqual(["r2", "r5"]);
  });

  it("does not show a missed row under the pending filter", () => {
    const filtered = filterRouteRows(
      rows,
      { buckets: new Set(["pending"]), types: noTypes },
      unknownTypes,
    );

    expect(ids(filtered)).toEqual(["r4"]);
  });

  describe("by type", () => {
    const byId: Record<string, Type[]> = {
      oddish: ["grass", "poison"],
      geodude: ["rock", "ground"],
      pidgey: ["normal", "flying"],
    };
    const typesOf = (mon: Mon) => byId[mon.speciesId];
    const monRow = (id: string, speciesId: string, status: RouteRow["status"] = "caught") =>
      makeRow({
        route: makeRoute({ id }),
        status,
        mon: makeMon({ id: `m-${id}`, speciesId }),
      });
    const typed = [
      monRow("a", "oddish"),
      monRow("b", "geodude"),
      monRow("c", "pidgey", "dead"),
      makeRow({ route: makeRoute({ id: "d" }), status: "missed" }),
      makeRow({ route: makeRoute({ id: "e" }), status: "skipped" }),
    ];

    it("matches a mon's first type", () => {
      const result = filterRouteRows(
        typed,
        { buckets: noBuckets, types: new Set(["rock"]) },
        typesOf,
      );
      expect(ids(result)).toEqual(["b"]);
    });

    it("matches a mon's second type", () => {
      const result = filterRouteRows(
        typed,
        { buckets: noBuckets, types: new Set(["poison"]) },
        typesOf,
      );
      expect(ids(result)).toEqual(["a"]);
    });

    it("matches any of several selected types", () => {
      const result = filterRouteRows(
        typed,
        { buckets: noBuckets, types: new Set(["flying", "ground"]) },
        typesOf,
      );
      expect(ids(result)).toEqual(["b", "c"]);
    });

    it("hides rows with no mon, skipped ones included", () => {
      const result = filterRouteRows(
        typed,
        { buckets: noBuckets, types: new Set(["grass", "rock", "normal"]) },
        typesOf,
      );
      expect(ids(result)).toEqual(["a", "b", "c"]);
    });

    it("hides a mon whose species has not loaded", () => {
      const result = filterRouteRows(
        typed,
        { buckets: noBuckets, types: new Set(["grass"]) },
        unknownTypes,
      );
      expect(result).toEqual([]);
    });

    it("applies the bucket and the type together", () => {
      const result = filterRouteRows(
        typed,
        { buckets: new Set(["fainted"]), types: new Set(["grass", "flying"]) },
        typesOf,
      );
      expect(ids(result)).toEqual(["c"]);
    });
  });
});

describe("searchRouteRows", () => {
  const rows = [
    makeRow({ route: makeRoute({ id: "r1", name: "Route 29" }) }),
    makeRow({ route: makeRoute({ id: "r2", name: "Union Cave" }) }),
    makeRow({ route: makeRoute({ id: "r3", name: "Dark Cave" }) }),
    makeRow({ route: makeRoute({ id: "r4", name: "Route 30", isCustom: true }) }),
  ];

  it("returns every row when the search is empty", () => {
    expect(searchRouteRows(rows, "")).toHaveLength(4);
  });

  it("returns every row when the search is only whitespace", () => {
    expect(searchRouteRows(rows, "   ")).toHaveLength(4);
  });

  it("matches a number anywhere in the name", () => {
    expect(searchRouteRows(rows, "29").map((row) => row.route.id)).toEqual(["r1"]);
  });

  it("matches every route with the text anywhere in the name, custom routes included", () => {
    expect(searchRouteRows(rows, "cave").map((row) => row.route.id)).toEqual(["r2", "r3"]);
    expect(searchRouteRows(rows, "30").map((row) => row.route.id)).toEqual(["r4"]);
  });

  it("is case-insensitive", () => {
    expect(searchRouteRows(rows, "UNION").map((row) => row.route.id)).toEqual(["r2"]);
  });

  it("returns no rows when nothing matches", () => {
    expect(searchRouteRows(rows, "xyz")).toEqual([]);
  });
});

/**
 * The sidebar's Routes counter and this screen's total are computed by different functions from
 * the same data, and both render as `24/31` on the same page. Nothing but this test stops them
 * disagreeing.
 */
describe("summariseRouteRows against summariseRun", () => {
  it("calls the same routes covered as the sidebar does", () => {
    const routes = [
      makeRoute({ id: "r1", name: "Route 1", order: 100 }),
      makeRoute({ id: "r2", name: "Route 2", order: 200 }),
      makeRoute({ id: "r3", name: "Route 3", order: 300 }),
      makeRoute({ id: "r4", name: "Route 4", order: 400 }),
      makeRoute({ id: "r5", name: "Route 5", order: 500 }),
    ];
    const encounters = [
      makeEncounter({ id: "e1", routeId: "r1", status: "caught", monId: "m1" }),
      makeEncounter({ id: "e2", routeId: "r2", status: "caught", monId: "m2" }),
      makeEncounter({ id: "e3", routeId: "r3", status: "missed" }),
      makeEncounter({ id: "e4", routeId: "r4", status: "skipped" }),
    ];
    const mons = [
      makeMon({ id: "m1", encounterId: "e1", status: "party", partySlot: 0 }),
      makeMon({ id: "m2", encounterId: "e2", status: "dead", partySlot: null }),
    ];

    const counters = summariseRouteRows(buildRouteRows({ routes, encounters, mons }));

    expect(counters.covered).toBe(summariseRun({ encounters, mons }).routesCovered);
    expect(counters.total).toBe(routes.length);
    expect(counters.pending).toBe(routes.length - counters.covered);
  });
});

describe("bonus rows", () => {
  const bonus = (name: string, overrides: Partial<Mon> = {}): BonusRow => {
    const route = makeRoute({ id: name, name });
    const [row] = buildBonusRows({
      routes: [route],
      mons: [makeMon({ encounterId: null, caughtRouteId: name, shiny: true, ...overrides })],
    });
    return row!;
  };

  it("search matches the route name like route rows do", () => {
    const rows = [bonus("Route 29"), bonus("Union Cave")];

    expect(searchBonusRows(rows, " union ").map((row) => row.route.name)).toEqual(["Union Cave"]);
    expect(searchBonusRows(rows, "  ")).toHaveLength(2);
  });

  it("the type filter keeps mons with a selected type", () => {
    const rows = [bonus("A", { speciesId: "a" }), bonus("B", { speciesId: "b" })];
    const typesOf = (mon: Mon): Type[] => (mon.speciesId === "a" ? ["water"] : ["fire"]);

    expect(filterBonusRows(rows, new Set<Type>(["water"]), typesOf)).toEqual([rows[0]]);
    expect(filterBonusRows(rows, new Set<Type>(), typesOf)).toHaveLength(2);
  });

  it("chips a dead mon fainted, a boxed one boxed and a party one party", () => {
    expect(chipForBonusMon(makeMon({ status: "dead" })).status).toBe("fainted");
    expect(chipForBonusMon(makeMon({ status: "box" })).status).toBe("boxed");
    expect(chipForBonusMon(makeMon({ status: "party" })).status).toBe("party");
  });
});
