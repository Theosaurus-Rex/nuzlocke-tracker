import { describe, expect, test } from "vitest";

import { GAMES } from "@/game/registry";
import { seedFights, seedRoutes } from "@/game/seed";
import { aceOf } from "@/test/verified-aces";

describe.each(Object.values(GAMES))("$id game data", (game) => {
  test("only is gift or static when present", () => {
    for (const route of game.routes) {
      expect([undefined, "gift", "static"]).toContain(route.only);
    }
  });

  test("the starter route is never tagged, since it is a mandatory encounter", () => {
    expect(game.routes.find((r) => r.id === "starter")?.only).toBeUndefined();
  });

  test("released is a valid ISO date", () => {
    expect(game.released).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(game.released).toISOString().slice(0, 10)).toBe(game.released);
  });

  test("has a non-empty full title distinct from every other game's", () => {
    expect(game.title.trim()).not.toBe("");
    const others = Object.values(GAMES).filter((other) => other.id !== game.id);
    expect(others.map((other) => other.title)).not.toContain(game.title);
  });

  test("registry key matches the game's own id", () => {
    expect(GAMES[game.id]).toBe(game);
  });

  test("route orders are unique and contiguous from 1", () => {
    const orders = game.routes.map((r) => r.order).toSorted((a, b) => a - b);
    expect(orders).toEqual(Array.from({ length: orders.length }, (_, i) => i + 1));
  });

  test("routes are listed in traversal order", () => {
    expect(game.routes.map((r) => r.order)).toEqual(game.routes.map((_, i) => i + 1));
  });

  test("route and fight ids are unique", () => {
    expect(new Set(game.routes.map((r) => r.id)).size).toBe(game.routes.length);
    expect(new Set(game.fights.map((f) => f.id)).size).toBe(game.fights.length);
  });

  test("fight orders are unique", () => {
    const orders = game.fights.map((f) => f.order);
    expect(new Set(orders).size).toBe(orders.length);
  });

  test("no fight has an empty roster", () => {
    for (const fight of game.fights) {
      expect(fight.roster.length).toBeGreaterThan(0);
    }
  });

  test("level cap milestones name real fights", () => {
    const ids = new Set(game.fights.map((f) => f.id));
    for (const { until } of game.levelCaps) {
      if ("fight" in until) expect(ids.has(until.fight), until.fight).toBe(true);
    }
  });

  test("level cap badge milestones strictly increase and fit the game's badge count", () => {
    const badgeCount = game.fights.filter((f) => f.grantsBadge).length;
    const counts = game.levelCaps.flatMap(({ until }) => ("badges" in until ? [until.badges] : []));
    counts.forEach((n, i) => {
      expect(Number.isInteger(n) && n >= 1 && n <= badgeCount, `badges ${String(n)}`).toBe(true);
      if (i > 0) expect(n).toBeGreaterThan(counts[i - 1] ?? Infinity);
    });
  });

  test("level caps never decrease within a path, or among milestones with no path", () => {
    const paths = new Set(game.levelCaps.map(({ path }) => path));
    for (const path of paths) {
      const caps = game.levelCaps.filter((m) => m.path === path).map(({ cap }) => cap);
      caps.forEach((cap, i) => {
        if (i > 0) expect(cap, String(path)).toBeGreaterThanOrEqual(caps[i - 1] ?? 0);
      });
    }
  });

  test("pathed level cap milestones all come before the ones with no path", () => {
    const firstUnpathed = game.levelCaps.findIndex(({ path }) => path === undefined);
    if (firstUnpathed === -1) return;
    for (const { path } of game.levelCaps.slice(firstUnpathed)) {
      expect(path).toBeUndefined();
    }
  });

  test("level caps are positive integers", () => {
    for (const { cap } of game.levelCaps) {
      expect(Number.isInteger(cap) && cap > 0, String(cap)).toBe(true);
    }
  });

  test("a fight has a badge only if it grants one, and badge sprites are all or nothing", () => {
    const hasSprites = game.fights.some((f) => f.badgeSprite !== null);
    for (const fight of game.fights) {
      expect(fight.badge !== null, fight.id).toBe(fight.grantsBadge);
      expect(fight.badgeSprite !== null, fight.id).toBe(hasSprites && fight.grantsBadge);
    }
  });

  test("a run seeds its routes and fights", () => {
    const routes = seedRoutes("run-1", game);
    const fights = seedFights("run-1", game);
    expect(routes.map((r) => r.gameRouteId)).toEqual(game.routes.map((r) => r.id));
    expect(fights.map((f) => f.gameFightId)).toEqual(game.fights.map((f) => f.id));
  });

  test("each fight cap is at least the ace of the fight it waits on", () => {
    const byId = new Map(game.fights.map((f) => [f.id, f]));
    for (const { cap, until } of game.levelCaps) {
      if ("fight" in until)
        expect(cap, until.fight).toBeGreaterThanOrEqual(aceOf(byId.get(until.fight)));
    }
  });
});
