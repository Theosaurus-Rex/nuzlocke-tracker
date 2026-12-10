import { describe, expect, test } from "vitest";

import type { FightDef, GameData } from "@/game/types";

export const aceOf = (fight: FightDef | undefined): number =>
  Math.max(...(fight?.roster.map((m) => m.level) ?? []));

interface Options {
  everyFightVerified?: boolean;
  badgeCaps?: boolean;
}

export function describeVerifiedAces(
  games: GameData[],
  aces: Record<string, number> | ((game: GameData) => Record<string, number>),
  { everyFightVerified = false, badgeCaps = false }: Options = {},
): void {
  describe.each(games)("$id verified aces", (game) => {
    const table = typeof aces === "function" ? aces(game) : aces;
    const byId = new Map(game.fights.map((f) => [f.id, f]));

    test.each(Object.entries(table))("%s has ace level %i", (id, expectedAce) => {
      expect(byId.get(id)).toBeDefined();
      expect(aceOf(byId.get(id))).toBe(expectedAce);
    });

    if (everyFightVerified) {
      test("every fight has a verified ace", () => {
        expect(Object.keys(table).toSorted()).toEqual(game.fights.map((f) => f.id).toSorted());
      });
    }

    if (badgeCaps) {
      test("badge caps are the verified gym aces, lowest first", () => {
        const gymIds = game.fights.filter((f) => f.grantsBadge).map((f) => f.id);
        const caps = game.levelCaps.filter(({ until }) => "badges" in until).map((m) => m.cap);
        const gymAces = gymIds.map((id) => table[id] ?? 0);
        expect(caps).toEqual(gymAces.toSorted((a, b) => a - b));
      });
    }
  });
}
