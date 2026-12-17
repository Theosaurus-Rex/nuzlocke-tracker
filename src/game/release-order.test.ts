import { describe, expect, it } from "vitest";

import type { GameData } from "@/game/types";

import { findGameByName, gamesInReleaseOrder, searchGames, sortByRelease } from "./release-order";

const ids = (games: GameData[]): string[] => games.map((game) => game.id);

describe("release order", () => {
  it("lists games by release date, pairs in registry order", () => {
    expect(ids(gamesInReleaseOrder())).toEqual([
      "red",
      "blue",
      "yellow",
      "gold",
      "silver",
      "crystal",
      "ruby",
      "sapphire",
      "firered",
      "leafgreen",
      "emerald",
      "diamond",
      "pearl",
      "platinum",
      "heartgold",
      "soulsilver",
      "black",
      "white",
      "black2",
      "white2",
      "x",
      "y",
      "omegaruby",
      "alphasapphire",
      "sun",
      "moon",
      "ultrasun",
      "ultramoon",
      "sword",
      "shield",
      "brilliantdiamond",
      "shiningpearl",
      "scarlet",
      "violet",
    ]);
  });

  it("keeps input order for games released on the same day", () => {
    const [a, b, c] = gamesInReleaseOrder();
    if (!a || !b || !c) throw new Error("Expected games");
    const sameDay = [c, { ...b, released: c.released }, { ...a, released: c.released }];
    expect(ids(sortByRelease(sameDay))).toEqual([c.id, b.id, a.id]);
  });
});

describe("game search", () => {
  it("matches any word, with prefix matches first", () => {
    expect(ids(searchGames("silver"))).toEqual(["silver", "soulsilver"]);
    expect(ids(searchGames("green"))).toEqual(["leafgreen"]);
    expect(ids(searchGames("diamond"))).toEqual(["diamond", "brilliantdiamond"]);
  });

  it("finds a game by exact name and nothing else", () => {
    expect(findGameByName("  heartgold ")?.id).toBe("heartgold");
    expect(findGameByName("heart")).toBeUndefined();
  });

  it("finds a game by its full title, accent or not", () => {
    expect(findGameByName("Pokémon HeartGold Version")?.id).toBe("heartgold");
    expect(findGameByName("pokemon x")?.id).toBe("x");
  });

  it("matches a word that only the full title has, after the short-name matches", () => {
    expect(ids(searchGames("pokemon red"))).toEqual(["red"]);
    expect(ids(searchGames("version 2"))).toEqual(["black2", "white2"]);
  });
});
