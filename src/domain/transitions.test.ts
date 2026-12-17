import { describe, expect, test } from "vitest";

import {
  amendMon,
  catchBonus,
  catchEncounter,
  catchShinyBonus,
  clearFight,
  evolveMon,
  finishRun,
  killMon,
  levelPartyToCap,
  missEncounter,
  setMissReason,
  moveMonToBox,
  moveMonToParty,
  placeMon,
  planEncounterReset,
  reorderParty,
  reviveMon,
  skipEncounter,
  unclearFight,
  type CatchDetails,
  type KillDetails,
  type MonAmendments,
} from "@/domain/transitions";
import type { Encounter, Mon, Moveset } from "@/domain/types";
import { makeDeath, makeEncounter, makeFight, makeMon, makeRun } from "@/test/factories";
import { padMoveset } from "@/domain/moveset";

const catchDetails: CatchDetails = {
  speciesId: "chikorita",
  levelCaught: 5,
  level: 5,
  placement: "party",
  nickname: null,
  gender: "female",
  nature: null,
  ability: null,
  heldItem: null,
  moves: padMoveset(["tackle"]),
  shiny: false,
};

const killDetails: KillDetails = {
  level: 12,
  routeId: "route-3",
  cause: { type: "wild", species: "geodude", level: 11, move: "rock-throw" },
  diedAt: "2026-09-17T01:00:00.000Z",
  notes: null,
};

/** Builds a party of mons occupying exactly the given slots (in `'party'` status). */
function partyInSlots(slots: number[]): Mon[] {
  return slots.map((slot) =>
    makeMon({ id: `party-mon-${String(slot)}`, status: "party", partySlot: slot }),
  );
}

describe("catchEncounter", () => {
  test("moves the encounter to caught and links the new mon", () => {
    // routeId is deliberately non-default here, to prove caughtRouteId is read from the
    // encounter, not hardcoded.
    const encounter = makeEncounter({ routeId: "route-42" });
    const { encounter: result, mon } = catchEncounter({
      encounter,
      party: [],
      box: [],
      monId: "mon-1",
      details: catchDetails,
    });

    expect(result.status).toBe("caught");
    expect(result.speciesId).toBe("chikorita");
    expect(result.level).toBe(5);
    expect(result.monId).toBe("mon-1");

    expect(mon).toMatchObject({
      id: "mon-1",
      speciesId: "chikorita",
      speciesIdCaught: "chikorita",
      level: 5,
      levelCaught: 5,
      status: "party",
      partySlot: 0,
      caughtRouteId: "route-42",
    });
  });

  test("sends the mon to the party with the next free slot when party has room", () => {
    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party: partyInSlots([0, 1, 2]),
      box: [],
      monId: "mon-4",
      details: catchDetails,
    });

    expect(mon.status).toBe("party");
    expect(mon.partySlot).toBe(3);
  });

  test("a gap in the party is reused before any higher slot: slots 0, 2, 3 occupied gets slot 1", () => {
    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party: partyInSlots([0, 2, 3]),
      box: [],
      monId: "mon-new",
      details: catchDetails,
    });

    expect(mon.status).toBe("party");
    expect(mon.partySlot).toBe(1);
  });

  test("no two party mons share a partySlot after a gap is filled", () => {
    const party = partyInSlots([0, 2, 3]);
    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party,
      box: [],
      monId: "mon-new",
      details: catchDetails,
    });

    const resultingParty = [...party, mon];
    const usedSlots = resultingParty.map((m) => m.partySlot);
    expect(new Set(usedSlots).size).toBe(usedSlots.length);
  });

  test("a full party (slots 0-5 occupied) boxes the catch with a null slot", () => {
    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party: partyInSlots([0, 1, 2, 3, 4, 5]),
      box: [],
      monId: "mon-7",
      details: catchDetails,
    });

    expect(mon.status).toBe("box");
    expect(mon.partySlot).toBeNull();
  });

  test("boxed and dead mons in the party array do not reserve their stale slots", () => {
    const staleBoxedMon = makeMon({ id: "boxed", status: "box", partySlot: 1 });
    const staleDeadMon = makeMon({ id: "dead", status: "dead", partySlot: 2 });
    const party = [staleBoxedMon, staleDeadMon, ...partyInSlots([0])];

    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party,
      box: [],
      monId: "mon-new",
      details: catchDetails,
    });

    // Slot 0 is genuinely occupied; slots 1 and 2 look occupied only via stale non-party rows,
    // so the lowest real free slot is 1, not 3.
    expect(mon.status).toBe("party");
    expect(mon.partySlot).toBe(1);
  });

  test.each([
    ["five entries", ["tackle", "growl", "vine-whip", "razor-leaf", "synthesis"]],
    ["three entries", ["tackle", null, "growl"]],
    ["an empty string", ["tackle", "", null, null]],
    ["a number", ["tackle", 5, null, null]],
  ])("throws when the catch details carry %s as moves", (_label, moves) => {
    const encounter = makeEncounter();
    const bad: CatchDetails = { ...catchDetails, moves: moves as unknown as Moveset };
    expect(() =>
      catchEncounter({ encounter, party: [], box: [], monId: "mon-1", details: bad }),
    ).toThrow(/4 move slots/);
  });

  test("accepts a catch with a gap between moves", () => {
    const details: CatchDetails = { ...catchDetails, moves: ["tackle", null, "growl", null] };
    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party: [],
      box: [],
      monId: "mon-1",
      details,
    });
    expect(mon.moves).toEqual(["tackle", null, "growl", null]);
  });

  test("the encounter records the level met at, not the mon's current level", () => {
    const details: CatchDetails = { ...catchDetails, levelCaught: 6, level: 18 };
    const { encounter: result, mon } = catchEncounter({
      encounter: makeEncounter(),
      party: [],
      box: [],
      monId: "mon-1",
      details,
    });

    expect(result.level).toBe(6);
    expect(mon.levelCaught).toBe(6);
    expect(mon.level).toBe(18);
  });

  test("placement 'box' boxes the catch with a null party slot even though the party has room", () => {
    const details: CatchDetails = { ...catchDetails, placement: "box" };
    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party: [],
      box: [],
      monId: "mon-1",
      details,
    });

    expect(mon.status).toBe("box");
    expect(mon.partySlot).toBeNull();
  });

  test("placement 'party' takes the lowest free slot, reusing a gap left by a boxed mon", () => {
    const staleBoxedMon = makeMon({ id: "boxed", status: "box", partySlot: 1 });
    const party = [staleBoxedMon, ...partyInSlots([0, 2])];
    const details: CatchDetails = { ...catchDetails, placement: "party" };

    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party,
      box: [],
      monId: "mon-new",
      details,
    });

    expect(mon.status).toBe("party");
    expect(mon.partySlot).toBe(1);
  });

  test("placement 'party' still overflows to the box when the party is full", () => {
    const details: CatchDetails = { ...catchDetails, placement: "party" };
    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party: partyInSlots([0, 1, 2, 3, 4, 5]),
      box: [],
      monId: "mon-7",
      details,
    });

    expect(mon.status).toBe("box");
    expect(mon.partySlot).toBeNull();
  });

  test("carries shiny from the catch details onto the new mon", () => {
    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party: [],
      box: [],
      monId: "mon-1",
      details: { ...catchDetails, shiny: true },
    });

    expect(mon.shiny).toBe(true);
  });

  test("throws when the current level is below the level caught", () => {
    const encounter = makeEncounter();
    const details: CatchDetails = { ...catchDetails, levelCaught: 20, level: 19 };
    let error: unknown;
    try {
      catchEncounter({ encounter, party: [], box: [], monId: "mon-1", details });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("20");
    expect((error as Error).message).toContain("19");
  });
});

describe("catchBonus as a gift", () => {
  const gift = (details = catchDetails) =>
    catchBonus({
      kind: "gift",
      runId: "run-1",
      routeId: "route-42",
      party: [],
      box: [],
      monId: "mon-1",
      details,
    });

  test("builds a mon with no encounter, tied to the route", () => {
    expect(gift()).toMatchObject({
      encounterId: null,
      caughtRouteId: "route-42",
      shiny: false,
      status: "party",
    });
  });

  test("keeps the shiny flag the details carry", () => {
    expect(gift({ ...catchDetails, shiny: true }).shiny).toBe(true);
  });
});

describe("catchShinyBonus", () => {
  const bonus = (overrides: Partial<Parameters<typeof catchShinyBonus>[0]> = {}) =>
    catchShinyBonus({
      runId: "run-1",
      routeId: "route-42",
      party: [],
      box: [],
      monId: "mon-1",
      details: catchDetails,
      ...overrides,
    });

  test("builds a shiny mon with no encounter, tied to the route", () => {
    expect(bonus()).toMatchObject({
      id: "mon-1",
      runId: "run-1",
      encounterId: null,
      caughtRouteId: "route-42",
      shiny: true,
      speciesId: "chikorita",
      status: "party",
      partySlot: 0,
    });
  });

  test("forces shiny even when the details say otherwise", () => {
    expect(bonus({ details: { ...catchDetails, shiny: false } }).shiny).toBe(true);
  });

  test("takes the lowest free slot when the party has a gap", () => {
    const mon = bonus({ party: partyInSlots([0, 2]) });

    expect(mon.partySlot).toBe(1);
  });

  test("overflows to the box when the party is full", () => {
    const mon = bonus({ party: partyInSlots([0, 1, 2, 3, 4, 5]) });

    expect(mon.status).toBe("box");
    expect(mon.partySlot).toBeNull();
  });

  test("placement 'box' boxes it with the party having room", () => {
    const mon = bonus({ details: { ...catchDetails, placement: "box" } });

    expect(mon.status).toBe("box");
    expect(mon.partySlot).toBeNull();
  });

  test("refuses a bad moveset and a current level below the level caught", () => {
    const moves = ["a", "b", "c", "d", "e"] as unknown as Moveset;

    expect(() => bonus({ details: { ...catchDetails, moves } })).toThrow(/4 move slots/);
    expect(() => bonus({ details: { ...catchDetails, levelCaught: 9, level: 5 } })).toThrow(
      /cannot be below/,
    );
  });
});

describe("catchEncounter box slots", () => {
  const boxedMon = (id: string, boxOrder: number) =>
    makeMon({ id, status: "box", partySlot: null, boxOrder });
  const toBox = { ...catchDetails, placement: "box" as const };

  test("a box catch takes the lowest free slot, reusing a gap", () => {
    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party: [],
      box: [boxedMon("a", 0), boxedMon("b", 1), boxedMon("c", 3)],
      monId: "new",
      details: toBox,
    });
    expect(mon.status).toBe("box");
    expect(mon.boxOrder).toBe(2);
  });

  test("a party catch has no box slot", () => {
    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party: [],
      box: [boxedMon("a", 0)],
      monId: "new",
      details: catchDetails,
    });
    expect(mon.boxOrder).toBeNull();
  });

  test("a catch overflowing a full party goes to the box with a slot", () => {
    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party: partyInSlots([0, 1, 2, 3, 4, 5]),
      box: [boxedMon("a", 0)],
      monId: "new",
      details: catchDetails,
    });
    expect(mon.status).toBe("box");
    expect(mon.boxOrder).toBe(1);
  });

  test("a full first box overflows into slot 30", () => {
    const box = Array.from({ length: 30 }, (_, i) => boxedMon(`m${String(i)}`, i));
    const { mon } = catchEncounter({
      encounter: makeEncounter(),
      party: [],
      box,
      monId: "new",
      details: toBox,
    });
    expect(mon.boxOrder).toBe(30);
  });
});

describe("missEncounter / skipEncounter", () => {
  const cases: {
    label: string;
    transition: (encounter: Encounter) => Encounter;
    expected: Encounter["status"];
  }[] = [
    {
      label: "missEncounter",
      transition: (encounter) => missEncounter(encounter, "fainted"),
      expected: "missed",
    },
    { label: "skipEncounter", transition: skipEncounter, expected: "skipped" },
  ];

  test.each(cases)("$label marks an open encounter as $expected", ({ transition, expected }) => {
    const result = transition(makeEncounter());
    expect(result.status).toBe(expected);
  });
});

describe("moveMonToBox", () => {
  test("boxes a party mon and clears its slot", () => {
    const mon = makeMon({ status: "party", partySlot: 2 });
    const result = moveMonToBox({ mon, box: [] });
    expect(result.status).toBe("box");
    expect(result.partySlot).toBeNull();
  });
});

describe("moveMonToBox slots", () => {
  const boxedMon = (id: string, boxOrder: number) =>
    makeMon({ id, status: "box", partySlot: null, boxOrder });

  test("takes the lowest free slot, reusing a gap", () => {
    const mon = makeMon({ status: "party", partySlot: 2 });
    const result = moveMonToBox({
      mon,
      box: [boxedMon("a", 0), boxedMon("b", 1), boxedMon("c", 3)],
    });
    expect(result.boxOrder).toBe(2);
  });

  test("does not count the mon's own stale slot", () => {
    const mon = makeMon({ status: "party", partySlot: 2, boxOrder: 0 });
    expect(moveMonToBox({ mon, box: [mon, boxedMon("b", 1)] }).boxOrder).toBe(0);
  });
});

describe("moveMonToParty", () => {
  test("clears the box slot", () => {
    const mon = makeMon({ id: "boxed-mon", status: "box", partySlot: null, boxOrder: 7 });
    expect(moveMonToParty({ mon, party: [] }).boxOrder).toBeNull();
  });

  test("assigns the next free slot when the party has room", () => {
    const mon = makeMon({ id: "boxed-mon", status: "box", partySlot: null });
    const party = partyInSlots([0, 1, 2, 3]);
    const result = moveMonToParty({ mon, party });
    expect(result.status).toBe("party");
    expect(result.partySlot).toBe(4);
  });

  test("a gap in the party is reused: slots 0, 2, 3 occupied gets slot 1", () => {
    const mon = makeMon({ id: "boxed-mon", status: "box", partySlot: null });
    const party = partyInSlots([0, 2, 3]);
    const result = moveMonToParty({ mon, party });
    expect(result.status).toBe("party");
    expect(result.partySlot).toBe(1);
  });

  test("throws when the party is already full", () => {
    const mon = makeMon({ id: "boxed-mon", status: "box", partySlot: null });
    const party = partyInSlots([0, 1, 2, 3, 4, 5]);
    expect(() => moveMonToParty({ mon, party })).toThrow(/cannot exceed 6/);
  });

  test("re-slotting a mon already in the party does not have it block itself", () => {
    // The party is full at 6, but one of those 6 is the mon being moved, so excluding it should
    // free its own slot rather than throwing.
    const mon = makeMon({ id: "already-in-party", status: "party", partySlot: 2 });
    const party = [...partyInSlots([0, 1, 3, 4, 5]), mon];

    const result = moveMonToParty({ mon, party });

    expect(result.status).toBe("party");
    expect(result.partySlot).toBe(2);
  });
});

describe("moveMonToParty with a chosen slot", () => {
  const boxed = makeMon({ id: "boxed-mon", status: "box", partySlot: null, boxOrder: 3 });

  test("lands in exactly that slot, even past a lower gap", () => {
    const result = moveMonToParty({ mon: boxed, party: partyInSlots([0, 2, 3]), slot: 4 });
    expect(result.partySlot).toBe(4);
  });

  test("fills a gap in the middle of the party", () => {
    const result = moveMonToParty({ mon: boxed, party: partyInSlots([0, 2, 3]), slot: 1 });
    expect(result).toMatchObject({ status: "party", partySlot: 1, boxOrder: null });
  });

  test("rejects an occupied slot", () => {
    expect(() => moveMonToParty({ mon: boxed, party: partyInSlots([0, 1]), slot: 1 })).toThrow(
      /already taken/,
    );
  });

  test("rejects a slot outside the party", () => {
    expect(() => moveMonToParty({ mon: boxed, party: [], slot: 6 })).toThrow(/between 0 and 5/);
    expect(() => moveMonToParty({ mon: boxed, party: [], slot: -1 })).toThrow(/between 0 and 5/);
  });

  test("lets a mon keep its own slot", () => {
    const mon = makeMon({ id: "in-party", status: "party", partySlot: 2 });
    expect(moveMonToParty({ mon, party: [mon], slot: 2 }).partySlot).toBe(2);
  });

  test("rejects a dead mon", () => {
    const dead = makeMon({ status: "dead", partySlot: null, boxOrder: null });
    expect(() => moveMonToParty({ mon: dead, party: [], slot: 0 })).toThrow(/dead/);
  });
});

describe("moveMonToBox with a chosen slot", () => {
  const boxedMon = (id: string, boxOrder: number) =>
    makeMon({ id, status: "box", partySlot: null, boxOrder });
  const mon = makeMon({ id: "party-mon", status: "party", partySlot: 1 });

  test("lands in exactly that slot", () => {
    const result = moveMonToBox({ mon, box: [boxedMon("a", 0)], slot: 7 });
    expect(result).toMatchObject({ status: "box", partySlot: null, boxOrder: 7 });
  });

  test("rejects an occupied slot", () => {
    expect(() => moveMonToBox({ mon, box: [boxedMon("a", 7)], slot: 7 })).toThrow(/already taken/);
  });

  test("rejects a negative slot", () => {
    expect(() => moveMonToBox({ mon, box: [], slot: -1 })).toThrow(/non-negative/);
  });
});

describe("placeMon", () => {
  const boxed = (id: string, boxOrder: number) =>
    makeMon({ id, status: "box", partySlot: null, boxOrder });
  const inParty = (id: string, partySlot: number) =>
    makeMon({ id, status: "party", partySlot, boxOrder: null });
  const byId = (mons: Mon[]) => new Map(mons.map((m) => [m.id, m]));

  test("puts a box mon into a party gap on exactly that slot", () => {
    const mons = [inParty("p0", 0), inParty("p2", 2), inParty("p3", 3), boxed("b", 5)];
    const changed = placeMon(mons, "b", { kind: "party", slot: 1 });
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatchObject({ id: "b", status: "party", partySlot: 1, boxOrder: null });
  });

  test("swaps a box mon with a full party and keeps the party at six", () => {
    const party = [0, 1, 2, 3, 4, 5].map((slot) => inParty(`p${String(slot)}`, slot));
    const mons = [...party, boxed("b", 9)];
    const changed = byId(placeMon(mons, "b", { kind: "party", slot: 3 }));
    expect(changed.size).toBe(2);
    expect(changed.get("b")).toMatchObject({ status: "party", partySlot: 3, boxOrder: null });
    expect(changed.get("p3")).toMatchObject({ status: "box", partySlot: null, boxOrder: 9 });
    const after = mons.map((m) => changed.get(m.id) ?? m);
    expect(after.filter((m) => m.status === "party")).toHaveLength(6);
  });

  test("moves a party mon into an empty box slot", () => {
    const mons = [inParty("p", 2), boxed("a", 0)];
    const changed = placeMon(mons, "p", { kind: "box", slot: 12 });
    expect(changed).toEqual([
      expect.objectContaining({ id: "p", status: "box", partySlot: null, boxOrder: 12 }),
    ]);
  });

  test("swaps a party mon with a box mon: each takes the other's slot", () => {
    const mons = [inParty("p", 4), boxed("b", 12)];
    const changed = byId(placeMon(mons, "p", { kind: "box", slot: 12 }));
    expect(changed.get("p")).toMatchObject({ status: "box", partySlot: null, boxOrder: 12 });
    expect(changed.get("b")).toMatchObject({ status: "party", partySlot: 4, boxOrder: null });
  });

  test("rejects a dead mon", () => {
    const dead = makeMon({ id: "d", status: "dead", partySlot: null, boxOrder: null });
    expect(() => placeMon([dead], "d", { kind: "party", slot: 0 })).toThrow(/dead/);
    expect(() => placeMon([dead], "d", { kind: "box", slot: 0 })).toThrow(/dead/);
  });

  test("moves a party mon to an empty party slot and leaves the gap behind", () => {
    const mons = [inParty("a", 0), inParty("b", 1), inParty("c", 2)];
    const changed = placeMon(mons, "a", { kind: "party", slot: 4 });
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatchObject({ id: "a", status: "party", partySlot: 4 });
  });

  test("moves a party mon into a gap between others", () => {
    const mons = [inParty("a", 0), inParty("b", 2), inParty("c", 5)];
    const changed = placeMon(mons, "c", { kind: "party", slot: 1 });
    expect(changed).toEqual([expect.objectContaining({ id: "c", partySlot: 1 })]);
  });

  test("swaps two party mons", () => {
    const mons = [inParty("a", 1), inParty("b", 3)];
    const changed = byId(placeMon(mons, "a", { kind: "party", slot: 3 }));
    expect(changed.get("a")).toMatchObject({ status: "party", partySlot: 3 });
    expect(changed.get("b")).toMatchObject({ status: "party", partySlot: 1 });
  });

  test("a party mon dropped on its own slot changes nothing", () => {
    expect(placeMon([inParty("a", 2)], "a", { kind: "party", slot: 2 })).toEqual([]);
  });

  test("rejects a party slot outside the party", () => {
    expect(() => placeMon([inParty("a", 0)], "a", { kind: "party", slot: 6 })).toThrow(
      /between 0 and 5/,
    );
  });

  test("rejects a box mon dropped on a box slot", () => {
    expect(() => placeMon([boxed("b", 0)], "b", { kind: "box", slot: 1 })).toThrow(
      /not in the party/,
    );
  });

  test("rejects an unknown mon", () => {
    expect(() => placeMon([], "nope", { kind: "party", slot: 0 })).toThrow(/not found/);
  });

  test("does not change its input", () => {
    const mons = [inParty("p", 4), boxed("b", 12)];
    const snapshot = structuredClone(mons);
    placeMon(mons, "p", { kind: "box", slot: 12 });
    expect(mons).toEqual(snapshot);
  });
});

describe("killMon", () => {
  test("marks a party mon dead and frees its slot", () => {
    const mon = makeMon({ status: "party", partySlot: 1 });
    const { mon: result, death } = killMon({ mon, deathId: "death-1", details: killDetails });

    expect(result.status).toBe("dead");
    expect(result.partySlot).toBeNull();
    expect(death.id).toBe("death-1");
    expect(death.monId).toBe(mon.id);
    expect(death.cause).toEqual(killDetails.cause);
  });

  test("clears the box slot of a boxed mon", () => {
    const mon = makeMon({ status: "box", partySlot: null, boxOrder: 4 });
    const { mon: result } = killMon({ mon, deathId: "death-5", details: killDetails });
    expect(result.boxOrder).toBeNull();
  });

  test("marks a boxed mon dead", () => {
    const mon = makeMon({ status: "box", partySlot: null });
    const { mon: result } = killMon({ mon, deathId: "death-2", details: killDetails });
    expect(result.status).toBe("dead");
    expect(result.partySlot).toBeNull();
  });

  test("throws on a mon that is already dead — there is no revive", () => {
    const mon = makeMon({ status: "dead", partySlot: null });
    expect(() => killMon({ mon, deathId: "death-3", details: killDetails })).toThrow(
      /already dead/,
    );
  });
});

describe("amendMon", () => {
  const amendments: MonAmendments = {
    nickname: "Sprout",
    gender: "male",
    level: 20,
    nature: "adamant",
    ability: "overgrow",
    heldItem: "oran-berry",
    moves: padMoveset(["vine-whip", "growth"]),
    shiny: false,
  };

  test("changes nickname, gender, level, nature, ability, heldItem and moves", () => {
    const mon = makeMon({
      nickname: null,
      gender: "female",
      level: 10,
      levelCaught: 10,
      nature: null,
      ability: null,
      heldItem: null,
      moves: padMoveset(["tackle"]),
    });

    const result = amendMon({ mon, amendments });

    expect(result.nickname).toBe("Sprout");
    expect(result.gender).toBe("male");
    expect(result.level).toBe(20);
    expect(result.nature).toBe("adamant");
    expect(result.ability).toBe("overgrow");
    expect(result.heldItem).toBe("oran-berry");
    expect(result.moves).toEqual(["vine-whip", "growth", null, null]);
  });

  test("preserves everything an amendment does not touch", () => {
    const mon = makeMon({
      speciesId: "bayleef",
      speciesIdCaught: "chikorita",
      levelCaught: 10,
      moves: padMoveset(["tackle", "razor-leaf"]),
      status: "box",
      partySlot: null,
      boxOrder: 3,
      caughtRouteId: "route-9",
      encounterId: "encounter-77",
      runId: "run-9",
      id: "mon-77",
    });

    const result = amendMon({
      mon,
      amendments: { ...amendments, level: 15, moves: mon.moves },
    });

    expect(result.speciesId).toBe("bayleef");
    expect(result.speciesIdCaught).toBe("chikorita");
    expect(result.levelCaught).toBe(10);
    expect(result.status).toBe("box");
    expect(result.partySlot).toBeNull();
    expect(result.boxOrder).toBe(3);
    expect(result.caughtRouteId).toBe("route-9");
    expect(result.encounterId).toBe("encounter-77");
    expect(result.runId).toBe("run-9");
    expect(result.id).toBe("mon-77");
  });

  test("replaces the mon's moves with the amendment's list", () => {
    const mon = makeMon({ moves: padMoveset(["tackle"]) });
    const result = amendMon({
      mon,
      amendments: { ...amendments, moves: padMoveset(["surf", "dig"]) },
    });
    expect(result.moves).toEqual(["surf", "dig", null, null]);
  });

  test("preserves the mon's moves when the amendment carries the same list", () => {
    const mon = makeMon({ moves: padMoveset(["tackle", "growl"]) });
    const result = amendMon({
      mon,
      amendments: { ...amendments, moves: padMoveset(["tackle", "growl"]) },
    });
    expect(result.moves).toEqual(["tackle", "growl", null, null]);
  });

  test("throws when the amendment carries more than 4 moves", () => {
    const mon = makeMon();
    expect(() =>
      amendMon({
        mon,
        amendments: {
          ...amendments,
          moves: ["tackle", "growl", "vine-whip", "razor-leaf", "synthesis"] as unknown as Moveset,
        },
      }),
    ).toThrow(/4 move slots/);
  });

  test("keeps a gap in the amended moves", () => {
    const result = amendMon({
      mon: makeMon(),
      amendments: { ...amendments, moves: ["tackle", null, "growl", null] },
    });
    expect(result.moves).toEqual(["tackle", null, "growl", null]);
  });

  test("amending a dead mon works and leaves it dead", () => {
    const mon = makeMon({ status: "dead", partySlot: null, levelCaught: 10 });
    const result = amendMon({ mon, amendments: { ...amendments, level: 15 } });
    expect(result.status).toBe("dead");
    expect(result.nickname).toBe("Sprout");
  });

  test("amending a party mon keeps its exact partySlot, gap included", () => {
    const mon = makeMon({ status: "party", partySlot: 4, levelCaught: 10 });
    const result = amendMon({ mon, amendments: { ...amendments, level: 15 } });
    expect(result.status).toBe("party");
    expect(result.partySlot).toBe(4);
  });

  test("can mark a mon shiny, or clear it, independent of every other amendment", () => {
    const mon = makeMon({ shiny: false });
    expect(amendMon({ mon, amendments: { ...amendments, shiny: true } }).shiny).toBe(true);

    const shinyMon = makeMon({ shiny: true });
    expect(amendMon({ mon: shinyMon, amendments: { ...amendments, shiny: false } }).shiny).toBe(
      false,
    );
  });

  test("throws when the amended level is below levelCaught", () => {
    const mon = makeMon({ levelCaught: 18 });
    let error: unknown;
    try {
      amendMon({ mon, amendments: { ...amendments, level: 6 } });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("18");
    expect((error as Error).message).toContain("6");
  });
});

describe("evolveMon", () => {
  it("changes the current species and nothing else", () => {
    const mon = makeMon({ speciesId: "bellsprout", speciesIdCaught: "bellsprout" });
    const evolved = evolveMon({ mon, speciesId: "weepinbell" });
    expect(evolved).toEqual({ ...mon, speciesId: "weepinbell" });
  });

  it("keeps the species it was caught as after a second evolve", () => {
    const mon = makeMon({ speciesId: "weepinbell", speciesIdCaught: "bellsprout" });
    expect(evolveMon({ mon, speciesId: "victreebel" }).speciesIdCaught).toBe("bellsprout");
  });

  it("rejects an empty species", () => {
    expect(() => evolveMon({ mon: makeMon(), speciesId: " " })).toThrow();
  });
});

describe("clearFight", () => {
  test("clears a pending fight and stamps clearedAt", () => {
    const fight = makeFight();
    const result = clearFight({ fight, clearedAt: "2026-09-17T02:00:00.000Z" });
    expect(result.status).toBe("cleared");
    expect(result.clearedAt).toBe("2026-09-17T02:00:00.000Z");
  });

  test("throws when the fight is already cleared", () => {
    const fight = makeFight({ status: "cleared", clearedAt: "2026-09-16T00:00:00.000Z" });
    expect(() => clearFight({ fight, clearedAt: "2026-09-17T02:00:00.000Z" })).toThrow(
      /not 'pending'/,
    );
  });
});

describe("unclearFight", () => {
  test("returns a cleared fight to pending and drops clearedAt", () => {
    const fight = makeFight({ status: "cleared", clearedAt: "2026-09-17T02:00:00.000Z" });
    const result = unclearFight({ fight });
    expect(result.status).toBe("pending");
    expect(result.clearedAt).toBeNull();
  });

  test("throws when the fight is still pending", () => {
    expect(() => unclearFight({ fight: makeFight() })).toThrow(/not 'cleared'/);
  });
});

describe("finishRun", () => {
  const finishedAt = "2026-12-01T00:00:00.000Z";

  test("a won run is finished with no fight", () => {
    const result = finishRun({ run: makeRun(), outcome: "won", finishedAt });
    expect(result).toMatchObject({
      status: "finished",
      outcome: "won",
      wipedAtFightId: null,
      finishedAt,
    });
  });

  test("a lost run keeps the fight that ended it", () => {
    const run = makeRun({ id: "run-1" });
    const fight = makeFight({ id: "fight-1", runId: "run-1" });
    const result = finishRun({ run, outcome: "lost", wipedAtFight: fight, finishedAt });
    expect(result).toMatchObject({ outcome: "lost", wipedAtFightId: "fight-1" });
  });

  test("a lost run may name no fight", () => {
    const result = finishRun({ run: makeRun(), outcome: "lost", finishedAt });
    expect(result.wipedAtFightId).toBeNull();
  });

  test("throws when the run is already finished", () => {
    const run = makeRun({ status: "finished", outcome: "won", finishedAt });
    expect(() => finishRun({ run, outcome: "lost", finishedAt })).toThrow(/not 'active'/);
  });

  test("throws when a fight belongs to another run", () => {
    const run = makeRun({ id: "run-1" });
    const fight = makeFight({ runId: "run-2" });
    expect(() => finishRun({ run, outcome: "lost", wipedAtFight: fight, finishedAt })).toThrow(
      /another run/,
    );
  });

  test("throws when a won run names a fight", () => {
    const run = makeRun({ id: "run-1" });
    const fight = makeFight({ runId: "run-1" });
    expect(() => finishRun({ run, outcome: "won", wipedAtFight: fight, finishedAt })).toThrow(
      /only a lost run/,
    );
  });
});

describe("planEncounterReset", () => {
  test("missed: plan removes only the encounter", () => {
    const encounter = makeEncounter({ status: "missed" });
    const plan = planEncounterReset({ encounter, mon: null, deaths: [] });
    expect(plan).toEqual({ encounterId: encounter.id, monId: null, deathIds: [] });
  });

  test("skipped: plan removes only the encounter", () => {
    const encounter = makeEncounter({ status: "skipped" });
    const plan = planEncounterReset({ encounter, mon: null, deaths: [] });
    expect(plan).toEqual({ encounterId: encounter.id, monId: null, deathIds: [] });
  });

  test("caught and alive: plan removes the encounter and the mon, no deaths", () => {
    const encounter = makeEncounter({ status: "caught", monId: "mon-1" });
    const mon = makeMon({ id: "mon-1", encounterId: encounter.id, status: "party" });
    const plan = planEncounterReset({ encounter, mon, deaths: [] });
    expect(plan).toEqual({ encounterId: encounter.id, monId: "mon-1", deathIds: [] });
  });

  test("caught and dead with one death: plan removes the encounter, mon and death", () => {
    const encounter = makeEncounter({ status: "caught", monId: "mon-1" });
    const mon = makeMon({ id: "mon-1", encounterId: encounter.id, status: "dead" });
    const death = makeDeath({ id: "death-1", monId: "mon-1" });
    const plan = planEncounterReset({ encounter, mon, deaths: [death] });
    expect(plan).toEqual({ encounterId: encounter.id, monId: "mon-1", deathIds: ["death-1"] });
  });

  test("throws for an open encounter", () => {
    const encounter = makeEncounter({ status: "open" });
    expect(() => planEncounterReset({ encounter, mon: null, deaths: [] })).toThrow(
      /has not been logged/,
    );
  });

  test("throws when the encounter has a monId but no mon was passed", () => {
    const encounter = makeEncounter({ status: "caught", monId: "mon-1" });
    expect(() => planEncounterReset({ encounter, mon: null, deaths: [] })).toThrow(/do not match/);
  });

  test("throws when a mon is passed for an encounter with no monId", () => {
    const encounter = makeEncounter({ status: "missed", monId: null });
    const mon = makeMon({ id: "mon-1", encounterId: encounter.id });
    expect(() => planEncounterReset({ encounter, mon, deaths: [] })).toThrow(/do not match/);
  });

  test("throws when the mon's encounterId is not the encounter's id", () => {
    const encounter = makeEncounter({ id: "encounter-1", status: "caught", monId: "mon-1" });
    const mon = makeMon({ id: "mon-1", encounterId: "encounter-other" });
    expect(() => planEncounterReset({ encounter, mon, deaths: [] })).toThrow(
      /does not belong to encounter/,
    );
  });

  test("throws when a death's monId is not the mon's id", () => {
    const encounter = makeEncounter({ status: "caught", monId: "mon-1" });
    const mon = makeMon({ id: "mon-1", encounterId: encounter.id, status: "dead" });
    const death = makeDeath({ id: "death-1", monId: "mon-other" });
    expect(() => planEncounterReset({ encounter, mon, deaths: [death] })).toThrow(
      /does not belong to its mon/,
    );
  });

  test("throws when deaths are given but mon is null", () => {
    const encounter = makeEncounter({ status: "missed", monId: null });
    const death = makeDeath({ id: "death-1", monId: "mon-1" });
    expect(() => planEncounterReset({ encounter, mon: null, deaths: [death] })).toThrow(
      /does not belong to its mon/,
    );
  });
});

describe("guard: encounter must be open", () => {
  const cases: [string, (encounter: Encounter) => unknown][] = [
    [
      "catchEncounter",
      (encounter) =>
        catchEncounter({ encounter, party: [], box: [], monId: "mon-1", details: catchDetails }),
    ],
    ["missEncounter", (encounter) => missEncounter(encounter, "fainted")],
    ["skipEncounter", (encounter) => skipEncounter(encounter)],
  ];

  test.each(cases)("%s throws when the encounter is not open", (_label, run) => {
    const encounter = makeEncounter({ status: "caught" });
    expect(() => run(encounter)).toThrow(/not 'open'/);
  });
});

describe("guard: mon must be alive", () => {
  const cases: [string, (mon: Mon) => unknown][] = [
    ["moveMonToBox", (mon) => moveMonToBox({ mon, box: [] })],
    ["moveMonToParty", (mon) => moveMonToParty({ mon, party: [] })],
  ];

  test.each(cases)("%s throws on a dead mon", (_label, run) => {
    const mon = makeMon({ status: "dead", partySlot: null });
    expect(() => run(mon)).toThrow(/already dead/);
  });
});

describe("input immutability", () => {
  // Every transition returns a new object rather than mutating its input. A mutating transition
  // would leave the caller's existing reference unchanged, so a shallow equality check in React
  // would never see the update and the component would not re-render.
  const catchEncounterInput = makeEncounter();
  const missEncounterInput = makeEncounter();
  const skipEncounterInput = makeEncounter();
  const moveMonToBoxInput = makeMon({ status: "party", partySlot: 2 });
  const moveMonToPartyInput = makeMon({ id: "boxed-mon", status: "box", partySlot: null });
  const killMonInput = makeMon({ status: "party", partySlot: 1 });
  const amendMonInput = makeMon({ levelCaught: 5 });
  const clearFightInput = makeFight();

  const cases: { label: string; input: object; run: () => void }[] = [
    {
      label: "catchEncounter",
      input: catchEncounterInput,
      run: () => {
        catchEncounter({
          encounter: catchEncounterInput,
          party: [],
          box: [],
          monId: "mon-1",
          details: catchDetails,
        });
      },
    },
    {
      label: "missEncounter",
      input: missEncounterInput,
      run: () => {
        missEncounter(missEncounterInput, "fainted");
      },
    },
    {
      label: "skipEncounter",
      input: skipEncounterInput,
      run: () => {
        skipEncounter(skipEncounterInput);
      },
    },
    {
      label: "moveMonToBox",
      input: moveMonToBoxInput,
      run: () => {
        moveMonToBox({ mon: moveMonToBoxInput, box: [] });
      },
    },
    {
      label: "moveMonToParty",
      input: moveMonToPartyInput,
      run: () => {
        moveMonToParty({ mon: moveMonToPartyInput, party: partyInSlots([0, 1, 2, 3]) });
      },
    },
    {
      label: "killMon",
      input: killMonInput,
      run: () => {
        killMon({ mon: killMonInput, deathId: "death-1", details: killDetails });
      },
    },
    {
      label: "amendMon",
      input: amendMonInput,
      run: () => {
        amendMon({
          mon: amendMonInput,
          amendments: {
            nickname: "Sprout",
            gender: "male",
            level: 20,
            nature: "adamant",
            ability: "overgrow",
            heldItem: "oran-berry",
            moves: padMoveset(["tackle"]),
            shiny: false,
          },
        });
      },
    },
    {
      label: "clearFight",
      input: clearFightInput,
      run: () => {
        clearFight({ fight: clearFightInput, clearedAt: "2026-09-17T02:00:00.000Z" });
      },
    },
  ];

  test.each(cases)("$label does not mutate its input", ({ input, run }) => {
    const snapshot = { ...input };
    run();
    expect(input).toEqual(snapshot);
  });
});

describe("reviveMon", () => {
  const dead = () => makeMon({ id: "dead-mon", status: "dead", partySlot: null });

  test("a dead mon goes to the box with no party slot", () => {
    const result = reviveMon({
      mon: dead(),
      party: partyInSlots([0, 1]),
      box: [],
      placement: "box",
    });
    expect(result.status).toBe("box");
    expect(result.partySlot).toBeNull();
  });

  test("a revived box mon takes the lowest free box slot", () => {
    const box = [0, 1, 3].map((slot) =>
      makeMon({ id: `box-${String(slot)}`, status: "box", partySlot: null, boxOrder: slot }),
    );
    const result = reviveMon({ mon: dead(), party: [], box, placement: "box" });
    expect(result.boxOrder).toBe(2);
  });

  test("a revived party mon has no box slot", () => {
    const stale = makeMon({ id: "dead-mon", status: "dead", partySlot: null, boxOrder: 5 });
    const result = reviveMon({ mon: stale, party: [], box: [], placement: "party" });
    expect(result.boxOrder).toBeNull();
  });

  test("a gap in the party is reused: slots 0, 2, 3 occupied gets slot 1", () => {
    const result = reviveMon({
      mon: dead(),
      party: partyInSlots([0, 2, 3]),
      box: [],
      placement: "party",
    });
    expect(result.status).toBe("party");
    expect(result.partySlot).toBe(1);
  });

  test("throws when the party is already full", () => {
    const party = partyInSlots([0, 1, 2, 3, 4, 5]);
    expect(() => reviveMon({ mon: dead(), party, box: [], placement: "party" })).toThrow(
      /cannot exceed 6/,
    );
  });

  test("throws for a living mon", () => {
    const mon = makeMon({ id: "alive", status: "box", partySlot: null });
    expect(() => reviveMon({ mon, party: [], box: [], placement: "box" })).toThrow(/not dead/);
  });
});

describe("reorderParty", () => {
  const ids = (mons: Mon[]) => mons.map((m) => [m.id, m.partySlot]);

  test("compacts a gapped party into slots 0, 1, 2 in the new order", () => {
    const result = reorderParty(partyInSlots([0, 2, 5]), [
      "party-mon-2",
      "party-mon-5",
      "party-mon-0",
    ]);
    expect(ids(result)).toEqual([
      ["party-mon-2", 0],
      ["party-mon-5", 1],
      ["party-mon-0", 2],
    ]);
  });

  test("returns only the mons whose slot changed", () => {
    const result = reorderParty(partyInSlots([0, 1, 2]), [
      "party-mon-0",
      "party-mon-2",
      "party-mon-1",
    ]);
    expect(ids(result).sort()).toEqual([
      ["party-mon-1", 2],
      ["party-mon-2", 1],
    ]);
  });

  test("refuses a list that misses a party mon", () => {
    expect(() => reorderParty(partyInSlots([0, 1]), ["party-mon-0"])).toThrow(/exactly once/);
  });

  test("refuses a list with an id that is not in the party", () => {
    expect(() =>
      reorderParty(partyInSlots([0, 1]), ["party-mon-0", "party-mon-1", "stranger"]),
    ).toThrow(/exactly once/);
    expect(() => reorderParty(partyInSlots([0, 1]), ["party-mon-0", "stranger"])).toThrow(
      /exactly once/,
    );
  });

  test("refuses a list with a duplicate id", () => {
    expect(() => reorderParty(partyInSlots([0, 1]), ["party-mon-0", "party-mon-0"])).toThrow(
      /exactly once/,
    );
  });
});

describe("levelPartyToCap", () => {
  const mons = [
    makeMon({ id: "low", status: "party", partySlot: 0, level: 10 }),
    makeMon({ id: "at-cap", status: "party", partySlot: 2, level: 20 }),
    makeMon({ id: "over", status: "party", partySlot: 4, level: 25 }),
    makeMon({ id: "gap-low", status: "party", partySlot: 5, level: 19 }),
    makeMon({ id: "boxed", status: "box", partySlot: null, boxOrder: 0, level: 5 }),
    makeMon({ id: "dead", status: "dead", partySlot: null, level: 5 }),
  ];

  test("raises only living party mons below the cap, to exactly the cap", () => {
    const changed = levelPartyToCap(mons, 20);
    expect(changed.map((mon) => [mon.id, mon.level])).toEqual([
      ["low", 20],
      ["gap-low", 20],
    ]);
  });

  test("changes nothing else about a raised mon", () => {
    const [low] = levelPartyToCap(mons, 20);
    expect(low).toEqual({ ...mons[0], level: 20 });
  });

  test("returns nothing when every party mon is at or over the cap", () => {
    expect(levelPartyToCap(mons, 5)).toEqual([]);
  });
});

describe("miss reasons", () => {
  it.each(["fainted", "fled"] as const)("missEncounter records %s", (reason) => {
    expect(missEncounter(makeEncounter(), reason).missReason).toBe(reason);
  });

  it("skipEncounter leaves the reason null", () => {
    expect(skipEncounter(makeEncounter()).missReason).toBeNull();
  });

  it("setMissReason changes the reason on a missed encounter", () => {
    const missed = missEncounter(makeEncounter(), "fainted");
    expect(setMissReason(missed, "fled").missReason).toBe("fled");
  });

  it("setMissReason fills in a missed encounter that predates reasons", () => {
    const legacy = makeEncounter({ status: "missed", missReason: null });
    expect(setMissReason(legacy, "fainted").missReason).toBe("fainted");
  });

  it.each(["open", "caught", "skipped"] as const)(
    "setMissReason rejects a %s encounter",
    (status) => {
      expect(() => setMissReason(makeEncounter({ status }), "fled")).toThrow(/not 'missed'/);
    },
  );
});
