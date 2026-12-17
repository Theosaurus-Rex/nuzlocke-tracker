import { describe, expect, test } from "vitest";

import { buildBonusRows, buildRouteRows } from "@/domain/route-rows";
import { makeEncounter, makeMon, makeRoute } from "@/test/factories";

describe("buildRouteRows", () => {
  test("a route with no encounter renders not-encountered with no mon", () => {
    const rows = buildRouteRows({
      routes: [makeRoute({ id: "route-1" })],
      encounters: [],
      mons: [],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]?.route.id).toBe("route-1");
    expect(rows[0]?.encounter).toBeNull();
    expect(rows[0]?.mon).toBeNull();
    expect(rows[0]?.status).toBe("not-encountered");
  });

  test("a caught encounter whose mon is alive renders caught", () => {
    const route = makeRoute({ id: "route-1" });
    const encounter = makeEncounter({
      id: "encounter-1",
      routeId: "route-1",
      status: "caught",
      monId: "mon-1",
    });
    const mon = makeMon({ id: "mon-1", status: "party" });

    const [row] = buildRouteRows({ routes: [route], encounters: [encounter], mons: [mon] });

    expect(row?.status).toBe("caught");
    expect(row?.mon?.id).toBe("mon-1");
  });

  test("a caught encounter whose mon is dead renders dead, not caught", () => {
    const route = makeRoute({ id: "route-1" });
    const encounter = makeEncounter({
      id: "encounter-1",
      routeId: "route-1",
      status: "caught",
      monId: "mon-1",
    });
    const mon = makeMon({ id: "mon-1", status: "dead" });

    const [row] = buildRouteRows({ routes: [route], encounters: [encounter], mons: [mon] });

    // The encounter's own status is "caught". Only the mon's status flips this to "dead", so a
    // passthrough of encounter.status would give the wrong answer here.
    expect(encounter.status).toBe("caught");
    expect(row?.status).toBe("dead");
  });

  test("a caught encounter whose monId matches no mon does not crash, and resolves mon to null", () => {
    const route = makeRoute({ id: "route-1" });
    const encounter = makeEncounter({
      id: "encounter-1",
      routeId: "route-1",
      status: "caught",
      monId: "missing-mon",
    });

    const [row] = buildRouteRows({ routes: [route], encounters: [encounter], mons: [] });

    expect(row?.mon).toBeNull();
    expect(row?.status).toBe("caught");
  });

  test.each(["missed", "skipped", "open"] as const)(
    "a %s encounter renders its own status",
    (status) => {
      const route = makeRoute({ id: "route-1" });
      const encounter = makeEncounter({ id: "encounter-1", routeId: "route-1", status });

      const [row] = buildRouteRows({ routes: [route], encounters: [encounter], mons: [] });

      expect(row?.status).toBe(status);
      expect(row?.encounter?.id).toBe("encounter-1");
    },
  );

  test("row order follows the input routes order, not ascending route.order", () => {
    const routeC = makeRoute({ id: "route-c", order: 300, name: "Route C" });
    const routeA = makeRoute({ id: "route-a", order: 100, name: "Route A" });
    const routeB = makeRoute({ id: "route-b", order: 200, name: "Route B" });

    const rows = buildRouteRows({
      routes: [routeC, routeA, routeB],
      encounters: [],
      mons: [],
    });

    expect(rows.map((row) => row.route.id)).toEqual(["route-c", "route-a", "route-b"]);
  });

  test("two encounters on one route resolve to the earliest by createdAt", () => {
    const route = makeRoute({ id: "route-1" });
    const later = makeEncounter({
      id: "encounter-later",
      routeId: "route-1",
      status: "missed",
      createdAt: "2026-09-18T00:00:00.000Z",
    });
    const earlier = makeEncounter({
      id: "encounter-earlier",
      routeId: "route-1",
      status: "skipped",
      createdAt: "2026-09-15T00:00:00.000Z",
    });

    const [row] = buildRouteRows({
      routes: [route],
      encounters: [later, earlier],
      mons: [],
    });

    expect(row?.encounter?.id).toBe("encounter-earlier");
    expect(row?.status).toBe("skipped");
  });
});

describe("buildBonusRows", () => {
  const routes = [
    makeRoute({ id: "route-1", name: "Route 1", order: 1 }),
    makeRoute({ id: "route-2", name: "Route 2", order: 2 }),
  ];

  test("lists mons tied to a route with no encounter, shiny ones as shiny and the rest as gifts", () => {
    const rows = buildBonusRows({
      routes,
      mons: [
        makeMon({ id: "gift", encounterId: null, caughtRouteId: "route-2", shiny: false }),
        makeMon({ id: "shiny", encounterId: null, caughtRouteId: "route-1", shiny: true }),
      ],
    });

    expect(rows.map((row) => [row.mon.id, row.kind, row.route.id])).toEqual([
      ["shiny", "shiny", "route-1"],
      ["gift", "gift", "route-2"],
    ]);
  });

  test("skips normal catches, starters and mons whose route is gone", () => {
    const rows = buildBonusRows({
      routes,
      mons: [
        makeMon({ id: "normal", encounterId: "enc-1", caughtRouteId: "route-1", shiny: true }),
        makeMon({ id: "starter", encounterId: null, caughtRouteId: null }),
        makeMon({ id: "orphan", encounterId: null, caughtRouteId: "deleted" }),
      ],
    });

    expect(rows).toEqual([]);
  });

  test("leaves the route rows and their counts alone", () => {
    const encounter = makeEncounter({ id: "e1", routeId: "route-1", status: "missed" });
    const bonus = makeMon({ id: "b", encounterId: null, caughtRouteId: "route-1", shiny: true });

    const withBonus = buildRouteRows({ routes, encounters: [encounter], mons: [bonus] });
    const without = buildRouteRows({ routes, encounters: [encounter], mons: [] });

    expect(withBonus).toEqual(without);
  });
});
