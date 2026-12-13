import { describe, expect, it } from "vitest";

import type { Mon } from "@/domain/types";
import type { Type } from "@/game/types";
import { makeMon } from "@/test/factories";

import { activeBoxFilterCount, filterMons, NO_BOX_FILTERS, type BoxFilters } from "./box-filter";

const TYPES_BY_ID: Record<string, Type[] | undefined> = {
  sprig: ["grass"],
  rocky: ["rock", "ground"],
  fish: ["water", "flying"],
  pending: undefined,
};

const MONS: Mon[] = [
  makeMon({ id: "sprig", level: 5, heldItem: null }),
  makeMon({ id: "rocky", level: 20, heldItem: "everstone" }),
  makeMon({ id: "fish", level: 20, heldItem: null }),
  makeMon({ id: "pending", level: 42, heldItem: "leftovers" }),
];

const typesOf = (mon: Mon) => TYPES_BY_ID[mon.id];

function ids(filters: Partial<BoxFilters>, mons: readonly Mon[] = MONS): string[] {
  return filterMons(mons, { ...NO_BOX_FILTERS, ...filters }, typesOf).map((mon) => mon.id);
}

describe("filterMons", () => {
  it("returns everyone, including mons whose types are unknown, with no filters", () => {
    expect(ids({})).toEqual(["sprig", "rocky", "fish", "pending"]);
  });

  it("keeps mons with a selected type", () => {
    expect(ids({ types: new Set<Type>(["grass"]) })).toEqual(["sprig"]);
  });

  it("matches a dual-type mon on its second type", () => {
    expect(ids({ types: new Set<Type>(["ground"]) })).toEqual(["rocky"]);
    expect(ids({ types: new Set<Type>(["flying"]) })).toEqual(["fish"]);
  });

  it("matches any of several selected types", () => {
    expect(ids({ types: new Set<Type>(["grass", "water"]) })).toEqual(["sprig", "fish"]);
  });

  it("drops a mon whose types have not loaded only while a type filter is on", () => {
    expect(ids({ types: new Set<Type>(["fire"]) })).toEqual([]);
    expect(ids({ heldItem: "holding" })).toEqual(["rocky", "pending"]);
  });

  it("filters by held item", () => {
    expect(ids({ heldItem: "holding" })).toEqual(["rocky", "pending"]);
    expect(ids({ heldItem: "none" })).toEqual(["sprig", "fish"]);
    expect(ids({ heldItem: "any" })).toHaveLength(4);
  });

  it("applies a minimum level alone, inclusive", () => {
    expect(ids({ minLevel: 20 })).toEqual(["rocky", "fish", "pending"]);
  });

  it("applies a maximum level alone, inclusive", () => {
    expect(ids({ maxLevel: 20 })).toEqual(["sprig", "rocky", "fish"]);
  });

  it("applies both bounds, inclusive, and allows a single level", () => {
    expect(ids({ minLevel: 5, maxLevel: 20 })).toEqual(["sprig", "rocky", "fish"]);
    expect(ids({ minLevel: 20, maxLevel: 20 })).toEqual(["rocky", "fish"]);
  });

  it("returns nothing when the bounds cross", () => {
    expect(ids({ minLevel: 30, maxLevel: 10 })).toEqual([]);
  });

  it("combines every filter with AND", () => {
    expect(
      ids({
        types: new Set<Type>(["rock", "water"]),
        heldItem: "none",
        minLevel: 10,
        maxLevel: 30,
      }),
    ).toEqual(["fish"]);
  });
});

describe("activeBoxFilterCount", () => {
  it("is zero with no filters", () => {
    expect(activeBoxFilterCount(NO_BOX_FILTERS)).toBe(0);
  });

  it("counts types as one however many are chosen", () => {
    expect(activeBoxFilterCount({ ...NO_BOX_FILTERS, types: new Set<Type>(["fire", "ice"]) })).toBe(
      1,
    );
  });

  it("counts a held item choice but not Any", () => {
    expect(activeBoxFilterCount({ ...NO_BOX_FILTERS, heldItem: "none" })).toBe(1);
    expect(activeBoxFilterCount({ ...NO_BOX_FILTERS, heldItem: "any" })).toBe(0);
  });

  it("counts level as one for either bound or both", () => {
    expect(activeBoxFilterCount({ ...NO_BOX_FILTERS, minLevel: 3 })).toBe(1);
    expect(activeBoxFilterCount({ ...NO_BOX_FILTERS, maxLevel: 0 })).toBe(1);
    expect(activeBoxFilterCount({ ...NO_BOX_FILTERS, minLevel: 3, maxLevel: 9 })).toBe(1);
  });

  it("adds the categories up", () => {
    expect(
      activeBoxFilterCount({
        types: new Set<Type>(["fire"]),
        heldItem: "holding",
        minLevel: 1,
        maxLevel: null,
      }),
    ).toBe(3);
  });
});
