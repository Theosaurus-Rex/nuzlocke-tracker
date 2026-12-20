/**
 * Covers `src/storage/backup.ts`, the JSON export/import backup this permadeath tracker relies on.
 * A bad import must never destroy good data.
 */

import { describe, expect, it } from "vitest";

import { SCHEMA_VERSION, type ExportBundle } from "@/domain/schema";
import type { Cause, Death, Encounter, Fight, Mon, Route, Run } from "@/domain/types";
import {
  makeDeathDraft,
  makeEncounterDraft,
  makeFightDraft,
  makeMonDraft,
  makeRouteDraft,
  makeRunDraft,
} from "@/test/factories";

import type { StorageAdapter } from "./adapter";
import {
  exportBundle,
  importBundle,
  parseBundle,
  previewImport,
  serializeBundle,
  type ImportMode,
} from "./backup";
import { createMemoryAdapter } from "./memory-adapter";

/** Seeds one run with one row in every child table, returning the adapter and every row. */
async function seedFullRun(
  adapter: StorageAdapter,
): Promise<{ run: Run; route: Route; mon: Mon; death: Death; fight: Fight }> {
  const run = await adapter.runs.put(makeRunDraft());
  const route = await adapter.routes.put(makeRouteDraft(run.id));
  const mon = await adapter.mons.put(makeMonDraft(run.id, { caughtRouteId: route.id }));
  const death = await adapter.deaths.put(makeDeathDraft(run.id, mon.id));
  const fight = await adapter.fights.put(makeFightDraft(run.id));
  return { run, route, mon, death, fight };
}

/** Unwraps a `get(id)` result, failing the test immediately (with a useful message) rather than
 * letting `undefined` flow into an equality assertion untyped. */
function mustExist<T>(row: T | undefined, what: string): T {
  if (row === undefined) {
    throw new Error(`expected ${what} to exist`);
  }
  return row;
}

function withoutOutcome(run: Run): Record<string, unknown> {
  const legacy: Record<string, unknown> = { ...run };
  delete legacy.outcome;
  delete legacy.wipedAtFightId;
  return legacy;
}

function withoutMissReason(encounter: Encounter): Record<string, unknown> {
  const legacy: Record<string, unknown> = { ...encounter };
  delete legacy.missReason;
  return legacy;
}

describe("round trip", () => {
  it("exporting then importing (replace) into a fresh adapter reproduces the data, including createdAt", async () => {
    const source = createMemoryAdapter();
    await source.init();
    const seeded = await seedFullRun(source);

    const bundle = await exportBundle(source);

    const target = createMemoryAdapter();
    await target.init();
    const summary = await importBundle(target, bundle, "replace");

    expect(summary.imported).toEqual([{ id: seeded.run.id, name: seeded.run.name }]);

    // importBundle writes via restoreMany, not put: a restore is not a modification, so every
    // row, including updatedAt, must come back byte-identical. put's own stamping is tested
    // separately in adapter.contract.ts.
    const importedRun = mustExist(await target.runs.get(seeded.run.id), "imported run");
    const importedRoute = mustExist(await target.routes.get(seeded.route.id), "imported route");
    const importedMon = mustExist(await target.mons.get(seeded.mon.id), "imported mon");
    const importedDeath = mustExist(await target.deaths.get(seeded.death.id), "imported death");
    const importedFight = mustExist(await target.fights.get(seeded.fight.id), "imported fight");

    expect(importedRun).toEqual(seeded.run);
    expect(importedRoute).toEqual(seeded.route);
    expect(importedMon).toEqual(seeded.mon);
    expect(importedDeath).toEqual(seeded.death);
    expect(importedFight).toEqual(seeded.fight);

    // Both timestamps are checked: a restore recovers rows, it does not modify them.
    expect(importedRun.createdAt).toBe(seeded.run.createdAt);
    expect(importedRun.updatedAt).toBe(seeded.run.updatedAt);
    expect(importedMon.createdAt).toBe(seeded.mon.createdAt);
    expect(importedMon.updatedAt).toBe(seeded.mon.updatedAt);
  });

  it("preserves a deliberately old updatedAt through an export/import cycle intact", async () => {
    const source = createMemoryAdapter();
    await source.init();
    const oldUpdatedAt = "2020-01-01T00:00:00.000Z";
    const run = await source.runs.put(makeRunDraft());
    // put always stamps updatedAt fresh. Back-date the row through restoreMany, the same path a
    // real restore uses, so updatedAt predates now without depending on the clock.
    const backdated = { ...run, updatedAt: oldUpdatedAt };
    await source.runs.restoreMany([backdated]);

    const bundle = await exportBundle(source);
    expect(bundle.runs[0]?.updatedAt).toBe(oldUpdatedAt);

    const target = createMemoryAdapter();
    await target.init();
    await importBundle(target, bundle, "replace");

    const imported = mustExist(await target.runs.get(run.id), "imported run");
    expect(imported.updatedAt).toBe(oldUpdatedAt);
    expect(imported).toEqual(backdated);
  });

  it("round-trips a shiny mon through export and import", async () => {
    const source = createMemoryAdapter();
    await source.init();
    const run = await source.runs.put(makeRunDraft());
    const mon = await source.mons.put(makeMonDraft(run.id, { shiny: true }));

    const bundle = await exportBundle(source);
    expect(bundle.mons[0]?.shiny).toBe(true);

    const target = createMemoryAdapter();
    await target.init();
    await importBundle(target, bundle, "replace");

    expect((await target.mons.get(mon.id))?.shiny).toBe(true);
  });
});

describe("SoulSilver runs", () => {
  it("survive export, parse and import into a fresh adapter", async () => {
    const source = createMemoryAdapter();
    await source.init();
    const run = await source.runs.put(makeRunDraft({ game: "soulsilver" }));

    const result = parseBundle(serializeBundle(await exportBundle(source)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const target = createMemoryAdapter();
    await target.init();
    await importBundle(target, result.bundle, "replace");

    expect((await target.runs.get(run.id))?.game).toBe("soulsilver");
  });

  it("are refused when the game is not a known id", async () => {
    const source = createMemoryAdapter();
    await source.init();
    await source.runs.put(makeRunDraft({ game: "soulsilver" }));
    const text = serializeBundle(await exportBundle(source)).replace(
      '"game": "soulsilver"',
      '"game": "not-a-game"',
    );

    expect(text).toContain("not-a-game");
    expect(parseBundle(text).ok).toBe(false);
  });
});

describe("boss fights", () => {
  it("survive export, parse and import into a fresh adapter", async () => {
    const source = createMemoryAdapter();
    await source.init();
    const run = await source.runs.put(makeRunDraft());
    const fight = await source.fights.put(
      makeFightDraft(run.id, { kind: "boss", grantsBadge: false }),
    );

    const result = parseBundle(serializeBundle(await exportBundle(source)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const target = createMemoryAdapter();
    await target.init();
    await importBundle(target, result.bundle, "replace");

    expect((await target.fights.get(fight.id))?.kind).toBe("boss");
  });
});

describe("serializeBundle", () => {
  it("is stable: the same data serializes to a byte-identical string", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    await seedFullRun(adapter);

    const bundle = await exportBundle(adapter);
    // exportedAt would otherwise differ between the two calls below. Pin it so this test is
    // about key order stability, not the clock.
    const fixedBundle: ExportBundle = { ...bundle, exportedAt: "2026-01-01T00:00:00.000Z" };

    expect(serializeBundle(fixedBundle)).toBe(serializeBundle(fixedBundle));
    expect(serializeBundle(fixedBundle)).toBe(serializeBundle({ ...fixedBundle }));
  });
});

function emptyBundle(overrides: Partial<ExportBundle> = {}): ExportBundle {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: "2026-01-01T00:00:00.000Z",
    runs: [],
    routes: [],
    encounters: [],
    mons: [],
    deaths: [],
    fights: [],
    ...overrides,
  };
}

describe("parseBundle — schemaVersion", () => {
  it("refuses a schemaVersion greater than SCHEMA_VERSION with a clear message", () => {
    const bundle = emptyBundle({ schemaVersion: SCHEMA_VERSION + 1 });

    const result = parseBundle(JSON.stringify(bundle));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(" ")).toMatch(/newer version/i);
    }
  });

  it("refuses a schemaVersion below the oldest readable one", () => {
    const bundle = emptyBundle({ schemaVersion: 3 });

    const result = parseBundle(JSON.stringify(bundle));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(" ")).toMatch(/older version/i);
    }
  });

  it("accepts a bundle at exactly SCHEMA_VERSION", () => {
    const result = parseBundle(JSON.stringify(emptyBundle()));
    expect(result.ok).toBe(true);
  });

  it("upgrades a version 4 bundle by padding each mon's moves to four slots", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const { mon } = await seedFullRun(adapter);
    const bundle = await exportBundle(adapter);
    const legacyMon = { ...mon, moves: ["tackle", "leer"] };
    const v4 = { ...bundle, schemaVersion: 4, mons: [legacyMon] };

    const result = parseBundle(JSON.stringify(v4));

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bundle.schemaVersion).toBe(SCHEMA_VERSION);
      expect(result.bundle.mons[0]?.moves).toEqual(["tackle", "leer", null, null]);
    }
  });

  it("still validates a version 4 bundle after upgrading it", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const { mon } = await seedFullRun(adapter);
    const bundle = await exportBundle(adapter);
    const v4 = { ...bundle, schemaVersion: 4, mons: [{ ...mon, moves: ["tackle", 5] }] };

    expect(parseBundle(JSON.stringify(v4)).ok).toBe(false);
  });

  it("upgrades a version 5 bundle by giving every run no outcome", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const { run } = await seedFullRun(adapter);
    const finished = await adapter.runs.put(
      makeRunDraft({ name: "Done", status: "finished", finishedAt: "2026-10-01T00:00:00.000Z" }),
    );
    const bundle = await exportBundle(adapter);
    const v5 = { ...bundle, schemaVersion: 5, runs: [run, finished].map(withoutOutcome) };

    const result = parseBundle(JSON.stringify(v5));

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bundle.schemaVersion).toBe(SCHEMA_VERSION);
      expect(result.bundle.runs).toHaveLength(2);
      for (const upgraded of result.bundle.runs) {
        expect(upgraded.outcome).toBeNull();
        expect(upgraded.wipedAtFightId).toBeNull();
      }
      expect(result.bundle.runs.map((r) => r.status).sort()).toEqual(["active", "finished"]);
    }
  });

  it("upgrades a version 6 bundle by giving every encounter no miss reason", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const { run, route } = await seedFullRun(adapter);
    await adapter.encounters.put(
      makeEncounterDraft(run.id, route.id, { status: "missed", speciesId: "rattata" }),
    );
    const bundle = await exportBundle(adapter);
    const v6 = {
      ...bundle,
      schemaVersion: 6,
      encounters: bundle.encounters.map((encounter) => withoutMissReason(encounter)),
    };

    const result = parseBundle(JSON.stringify(v6));

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bundle.schemaVersion).toBe(SCHEMA_VERSION);
      expect(result.bundle.encounters).toHaveLength(1);
      expect(result.bundle.encounters[0]?.status).toBe("missed");
      expect(result.bundle.encounters[0]?.missReason).toBeNull();
    }
  });

  it("keeps a recorded miss reason through an export and import", async () => {
    const source = createMemoryAdapter();
    await source.init();
    const { run, route } = await seedFullRun(source);
    const missed = await source.encounters.put(
      makeEncounterDraft(run.id, route.id, { status: "missed", missReason: "fled" }),
    );
    const parsed = parseBundle(serializeBundle(await exportBundle(source)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const target = createMemoryAdapter();
    await target.init();
    await importBundle(target, parsed.bundle, "replace");

    expect((await target.encounters.get(missed.id))?.missReason).toBe("fled");
  });

  it("rejects a miss reason that is not fainted or fled", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const { run, route } = await seedFullRun(adapter);
    await adapter.encounters.put(
      makeEncounterDraft(run.id, route.id, { status: "missed", missReason: "fled" }),
    );
    const bundle = await exportBundle(adapter);
    const bad = {
      ...bundle,
      encounters: bundle.encounters.map((encounter) => ({ ...encounter, missReason: "ran" })),
    };

    const result = parseBundle(JSON.stringify(bad));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(" ")).toMatch(/missReason/);
    }
  });

  it("rejects a miss reason on a caught encounter", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const { run, route } = await seedFullRun(adapter);
    await adapter.encounters.put(
      makeEncounterDraft(run.id, route.id, { status: "caught", monId: "mon-1" }),
    );
    const bundle = await exportBundle(adapter);
    const bad = {
      ...bundle,
      encounters: bundle.encounters.map((encounter) => ({ ...encounter, missReason: "fled" })),
    };

    const result = parseBundle(JSON.stringify(bad));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(" ")).toMatch(/only a missed encounter/);
    }
  });

  it("carries a version 4 bundle through to the current version", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    await seedFullRun(adapter);
    const bundle = await exportBundle(adapter);
    const v4 = {
      ...bundle,
      schemaVersion: 4,
      runs: bundle.runs.map(withoutOutcome),
    };

    const result = parseBundle(JSON.stringify(v4));

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bundle.runs[0]?.outcome).toBeNull();
      expect(result.bundle.schemaVersion).toBe(SCHEMA_VERSION);
    }
  });

  it("round-trips a gap in a mon's moves, in the same slot", async () => {
    const source = createMemoryAdapter();
    await source.init();
    const run = await source.runs.put(makeRunDraft());
    const mon = await source.mons.put(
      makeMonDraft(run.id, { moves: ["tackle", null, "ember", null] }),
    );
    const text = serializeBundle(await exportBundle(source));

    const parsed = parseBundle(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const target = createMemoryAdapter();
    await target.init();
    await importBundle(target, parsed.bundle, "replace");

    const imported = mustExist(await target.mons.get(mon.id), "imported mon");
    expect(imported.moves).toEqual(["tackle", null, "ember", null]);
  });
});

describe("parseBundle — row validation", () => {
  it("refuses a run missing id", () => {
    const bundle = emptyBundle({
      runs: [
        {
          ...makeRunDraft(),
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          ownerId: null,
          deletedAt: null,
        },
      ] as unknown as Run[],
    });

    const result = parseBundle(JSON.stringify(bundle));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('"id"'))).toBe(true);
    }
  });

  it("refuses a row whose primitive field has the wrong type", () => {
    const run: Run = {
      id: "run-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      ownerId: null,
      deletedAt: null,
      ...makeRunDraft({ name: 42 as unknown as string }),
    };
    const bundle = emptyBundle({ runs: [run] });

    const result = parseBundle(JSON.stringify(bundle));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('"name"'))).toBe(true);
    }
  });

  it("refuses a row with a bad enum value", () => {
    const run: Run = {
      id: "run-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      ownerId: null,
      deletedAt: null,
      ...makeRunDraft({ status: "in-progress" as unknown as Run["status"] }),
    };
    const bundle = emptyBundle({ runs: [run] });

    const result = parseBundle(JSON.stringify(bundle));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('"status"'))).toBe(true);
    }
  });

  it("refuses a cause whose variant does not match its fields (a stray fightId on a non-trainer cause)", () => {
    const run: Run = {
      id: "run-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      ownerId: null,
      deletedAt: null,
      ...makeRunDraft(),
    };
    const mon: Mon = {
      id: "mon-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      ownerId: null,
      deletedAt: null,
      ...makeMonDraft(run.id),
    };
    const malformedCause = {
      type: "status",
      status: "poison",
      fightId: "fight-1",
    } as unknown as Cause;
    const death: Death = {
      id: "death-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      ownerId: null,
      deletedAt: null,
      ...makeDeathDraft(run.id, mon.id, { cause: malformedCause }),
    };
    const bundle = emptyBundle({ runs: [run], mons: [mon], deaths: [death] });

    const result = parseBundle(JSON.stringify(bundle));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes("fightId"))).toBe(true);
    }
  });

  it("refuses a bundle whose runId references an absent run", () => {
    const route: Route = {
      id: "route-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      ownerId: null,
      deletedAt: null,
      ...makeRouteDraft("no-such-run"),
    };
    const bundle = emptyBundle({ routes: [route] });

    const result = parseBundle(JSON.stringify(bundle));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes("runId"))).toBe(true);
    }
  });

  it("accumulates multiple errors rather than stopping at the first", () => {
    const run: Run = {
      id: "run-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      ownerId: null,
      deletedAt: null,
      ...makeRunDraft({ status: "bogus" as unknown as Run["status"] }),
    };
    const route: Route = {
      id: "route-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      ownerId: null,
      deletedAt: null,
      ...makeRouteDraft("no-such-run"),
    };
    const bundle = emptyBundle({ runs: [run], routes: [route] });

    const result = parseBundle(JSON.stringify(bundle));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.length).toBeGreaterThanOrEqual(2);
      expect(result.errors.some((e) => e.includes('"status"'))).toBe(true);
      expect(result.errors.some((e) => e.includes("runId"))).toBe(true);
    }
  });

  it("refuses text that is not valid JSON", () => {
    const result = parseBundle("{ not json");
    expect(result.ok).toBe(false);
  });
});

/** One valid row per table, cross-linked (route/mon/death/fight all point back at the same run,
 * the death at the same mon). Deliberately all-valid, so `bundleWithBadField` can break exactly
 * one field and any resulting error is attributable to that field alone. */
function baseValidBundle(): ExportBundle {
  const timestamp = "2026-01-01T00:00:00.000Z";
  const run: Run = {
    id: "run-1",
    createdAt: timestamp,
    updatedAt: timestamp,
    ownerId: null,
    deletedAt: null,
    ...makeRunDraft(),
  };
  const route: Route = {
    id: "route-1",
    createdAt: timestamp,
    updatedAt: timestamp,
    ownerId: null,
    deletedAt: null,
    ...makeRouteDraft(run.id),
  };
  const encounter: Encounter = {
    id: "enc-1",
    createdAt: timestamp,
    updatedAt: timestamp,
    ownerId: null,
    deletedAt: null,
    ...makeEncounterDraft(run.id, route.id),
  };
  const mon: Mon = {
    id: "mon-1",
    createdAt: timestamp,
    updatedAt: timestamp,
    ownerId: null,
    deletedAt: null,
    ...makeMonDraft(run.id, { caughtRouteId: route.id }),
  };
  const death: Death = {
    id: "death-1",
    createdAt: timestamp,
    updatedAt: timestamp,
    ownerId: null,
    deletedAt: null,
    ...makeDeathDraft(run.id, mon.id),
  };
  const fight: Fight = {
    id: "fight-1",
    createdAt: timestamp,
    updatedAt: timestamp,
    ownerId: null,
    deletedAt: null,
    ...makeFightDraft(run.id),
  };

  return emptyBundle({
    runs: [run],
    routes: [route],
    encounters: [encounter],
    mons: [mon],
    deaths: [death],
    fights: [fight],
  });
}

/** The fixture id `baseValidBundle` gives the one row in each table, so a case's error can be
 * matched to the exact row it broke. */
const FIELD_RULE_ROW_ID = {
  runs: "run-1",
  routes: "route-1",
  encounters: "enc-1",
  mons: "mon-1",
  deaths: "death-1",
  fights: "fight-1",
} as const;

type FieldRuleTable = keyof typeof FIELD_RULE_ROW_ID;

/** The base bundle with a single field of one table's one row replaced by `badValue`. Everything
 * else stays valid, so a failure is caused by that field's rule and nothing else. */
function bundleWithBadField(table: FieldRuleTable, field: string, badValue: unknown): ExportBundle {
  const base = baseValidBundle();
  const rows = base[table] as unknown as Record<string, unknown>[];
  const [row] = rows;
  const patched = { ...row, [field]: badValue };
  return { ...base, [table]: [patched] };
}

describe("parseBundle — killer's move", () => {
  const trainerCause = {
    type: "trainer",
    fightId: null,
    trainerName: null,
    species: "rattata",
    level: 4,
  };
  const wildCause = { type: "wild", species: "geodude", level: 10 };

  function bundleWithCause(cause: Record<string, unknown>): string {
    const base = baseValidBundle();
    const [death] = base.deaths;
    return JSON.stringify({ ...base, deaths: [{ ...death, cause }] });
  }

  it.each([
    ["trainer", trainerCause],
    ["wild", wildCause],
  ])("accepts a %s cause with move null", (_type, cause) => {
    expect(parseBundle(bundleWithCause({ ...cause, move: null })).ok).toBe(true);
  });

  it.each([
    ["trainer", trainerCause],
    ["wild", wildCause],
  ])("rejects a %s cause with an empty move", (_type, cause) => {
    const result = parseBundle(bundleWithCause({ ...cause, move: "" }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('"cause.move"'))).toBe(true);
    }
  });

  it.each([
    ["trainer", trainerCause],
    ["wild", wildCause],
  ])("rejects a %s cause with no move key", (_type, cause) => {
    const result = parseBundle(bundleWithCause(cause));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('"cause.move"'))).toBe(true);
    }
  });
});

describe("parseBundle — gift rules", () => {
  function bundleWithRules(rules: Record<string, unknown>): string {
    const bundle = baseValidBundle();
    const run = bundle.runs[0];
    if (run === undefined) throw new Error("fixture has no run");
    const withoutGift: Record<string, unknown> = { ...run.rules, ...rules };
    for (const key of Object.keys(withoutGift)) {
      if (withoutGift[key] === undefined) delete withoutGift[key];
    }
    return JSON.stringify({ ...bundle, runs: [{ ...run, rules: withoutGift }] });
  }

  it("reads a run saved before the gift rules existed as both off", () => {
    const result = parseBundle(bundleWithRules({ giftClause: undefined, noGifts: undefined }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.bundle.runs[0]?.rules.giftClause).toBe(false);
    expect(result.bundle.runs[0]?.rules.noGifts).toBe(false);
  });

  it("keeps the gift rules a backup carries", () => {
    const result = parseBundle(bundleWithRules({ giftClause: true }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.bundle.runs[0]?.rules.giftClause).toBe(true);
  });

  it("rejects a gift rule that is not a boolean", () => {
    const result = parseBundle(bundleWithRules({ noGifts: "yes" }));
    expect(result.ok).toBe(false);
  });
});

describe("parseBundle — field rules", () => {
  it("accepts the base fixture bundle unmodified (control for the cases below)", () => {
    const result = parseBundle(JSON.stringify(baseValidBundle()));
    expect(result.ok).toBe(true);
  });

  it.each<[FieldRuleTable, string, unknown]>([
    // non-empty-string fields: "" and a number
    ["runs", "name", ""],
    ["runs", "name", 42],
    ["routes", "name", ""],
    ["routes", "name", 42],
    ["encounters", "routeId", ""],
    ["encounters", "routeId", 9],
    ["mons", "speciesId", ""],
    ["mons", "speciesId", 1],
    ["deaths", "monId", ""],
    ["deaths", "monId", 2],
    ["fights", "name", ""],
    ["fights", "name", 8],

    // nullable-string fields: a number
    ["runs", "finishedAt", 123],
    ["routes", "gameRouteId", 5],
    ["encounters", "speciesId", 3],
    ["mons", "nickname", 5],
    ["deaths", "routeId", 4],
    ["fights", "gameFightId", 6],

    // plain string field (not non-empty): a number
    ["deaths", "diedAt", 12345],

    // number fields: null and a string
    ["routes", "order", null],
    ["routes", "order", "1"],
    ["mons", "level", null],
    ["mons", "level", "5"],
    ["deaths", "level", null],
    ["deaths", "level", "10"],
    ["fights", "order", null],
    ["fights", "order", "1"],

    // nullable-number fields: a string
    ["encounters", "level", "5"],
    ["mons", "partySlot", "0"],
    ["fights", "levelCap", "15"],

    // boolean fields: a string
    ["routes", "isCustom", "yes"],
    ["fights", "grantsBadge", "true"],
    ["mons", "shiny", "yes"],

    // enum fields: an unrecognised value
    ["runs", "status", "in-progress"],
    ["encounters", "status", "unknown"],
    ["mons", "gender", "unknown"],
    ["mons", "status", "fainted"],
    ["fights", "kind", "gatekeeper"],

    // Mon.moves: wrong length, a non-string entry, an empty string, not an array
    ["mons", "moves", ["tackle", null, null]],
    ["mons", "moves", ["a", "b", "c", "d", "e"]],
    ["mons", "moves", ["tackle", 5, null, null]],
    ["mons", "moves", ["tackle", "", null, null]],
    ["mons", "moves", "tackle"],
  ])("rejects %s.%s = %p, naming that table and field", (table, field, badValue) => {
    const bundle = bundleWithBadField(table, field, badValue);

    const result = parseBundle(JSON.stringify(bundle));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      const label = `${table}[${FIELD_RULE_ROW_ID[table]}]`;
      expect(result.errors.some((e) => e.startsWith(label) && e.includes(`"${field}"`))).toBe(true);
    }
  });
});

describe("importBundle — merge", () => {
  it("adds new runs and leaves an existing run's rows byte-identical", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const existing = await seedFullRun(adapter);

    const other = createMemoryAdapter();
    await other.init();
    const incoming = await seedFullRun(other);
    const incomingBundle = await exportBundle(other);

    const summary = await importBundle(adapter, incomingBundle, "merge");

    expect(summary.imported).toEqual([{ id: incoming.run.id, name: incoming.run.name }]);
    expect(summary.skipped).toEqual([]);
    expect(summary.rowCounts).toEqual({
      runs: 1,
      routes: 1,
      encounters: 0,
      mons: 1,
      deaths: 1,
      fights: 1,
    });

    expect(await adapter.runs.get(incoming.run.id)).toBeDefined();
    expect(await adapter.mons.get(incoming.mon.id)).toBeDefined();

    expect(await adapter.runs.get(existing.run.id)).toEqual(existing.run);
    expect(await adapter.routes.get(existing.route.id)).toEqual(existing.route);
    expect(await adapter.mons.get(existing.mon.id)).toEqual(existing.mon);
    expect(await adapter.deaths.get(existing.death.id)).toEqual(existing.death);
    expect(await adapter.fights.get(existing.fight.id)).toEqual(existing.fight);
  });

  it("skips a run whose id already exists, reporting it, and does not touch its rows", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const existing = await seedFullRun(adapter);

    const bundle = await exportBundle(adapter);
    // Mutate the incoming copy, not the stored one, so a pass here means "untouched", not
    // "overwritten with the same value by coincidence".
    const mutatedBundle: ExportBundle = {
      ...bundle,
      runs: bundle.runs.map((run) => ({ ...run, name: "Mutated Name" })),
    };

    const summary = await importBundle(adapter, mutatedBundle, "merge");

    expect(summary.imported).toEqual([]);
    expect(summary.skipped).toEqual([{ id: existing.run.id, name: "Mutated Name" }]);
    expect(summary.rowCounts.runs).toBe(0);

    const stored = await adapter.runs.get(existing.run.id);
    expect(stored?.name).toBe("Test Run");
    expect(stored).toEqual(existing.run);
  });
});

describe("importBundle — replace", () => {
  it("clears existing data before writing the bundle", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const stale = await seedFullRun(adapter);

    const other = createMemoryAdapter();
    await other.init();
    const incoming = await seedFullRun(other);
    const incomingBundle = await exportBundle(other);

    const summary = await importBundle(adapter, incomingBundle, "replace");

    expect(summary.imported).toEqual([{ id: incoming.run.id, name: incoming.run.name }]);
    expect(await adapter.runs.get(stale.run.id)).toBeUndefined();
    expect(await adapter.runs.getAll()).toHaveLength(1);
    expect(await adapter.runs.get(incoming.run.id)).toBeDefined();
  });
});

/**
 * previewImport shares planImport with importBundle rather than re-deriving the rule. These
 * tests build and preview a bundle, then actually import it, and assert the two agree, so a bug
 * in the shared filter fails both the same way.
 */
describe("previewImport", () => {
  it("merge mode: agrees with importBundle, including for a colliding run that owns child rows", async () => {
    const target = createMemoryAdapter();
    await target.init();
    const existing = await seedFullRun(target);
    const existingBundle = await exportBundle(target);

    const other = createMemoryAdapter();
    await other.init();
    const incoming = await seedFullRun(other);
    const incomingBundle = await exportBundle(other);

    // One run collides with what's already in target. The other doesn't. A merge filter that
    // selected child rows by the wrong run set would show up in one half but not the other.
    const bundle: ExportBundle = {
      schemaVersion: incomingBundle.schemaVersion,
      exportedAt: incomingBundle.exportedAt,
      runs: [...existingBundle.runs, ...incomingBundle.runs],
      routes: [...existingBundle.routes, ...incomingBundle.routes],
      encounters: [...existingBundle.encounters, ...incomingBundle.encounters],
      mons: [...existingBundle.mons, ...incomingBundle.mons],
      deaths: [...existingBundle.deaths, ...incomingBundle.deaths],
      fights: [...existingBundle.fights, ...incomingBundle.fights],
    };

    const existingRuns = await target.runs.getAll();
    const preview = previewImport(bundle, "merge", existingRuns);
    const summary = await importBundle(target, bundle, "merge");

    expect(preview.toImport).toEqual(summary.imported);
    expect(preview.toSkip).toEqual(summary.skipped);
    expect(preview.rowCounts).toEqual(summary.rowCounts);

    // The agreement above only means something if both halves were actually exercised.
    expect(preview.toImport).toEqual([{ id: incoming.run.id, name: incoming.run.name }]);
    expect(preview.toSkip).toEqual([{ id: existing.run.id, name: existing.run.name }]);
  });

  it("replace mode: agrees with importBundle against an adapter seeded with runs absent from the bundle", async () => {
    const target = createMemoryAdapter();
    await target.init();
    await seedFullRun(target); // present in the adapter, absent from the incoming bundle entirely

    const other = createMemoryAdapter();
    await other.init();
    await seedFullRun(other);
    const bundle = await exportBundle(other);

    const existingRuns = await target.runs.getAll();
    const preview = previewImport(bundle, "replace", existingRuns);
    const summary = await importBundle(target, bundle, "replace");

    expect(preview.toImport).toEqual(summary.imported);
    expect(preview.toSkip).toEqual(summary.skipped);
    expect(preview.rowCounts).toEqual(summary.rowCounts);
  });
});

/**
 * Wraps a StorageAdapter so mons.restoreMany always rejects. transaction re-wraps the scoped
 * adapter it hands the callback, so the failure is visible inside a transaction, proving a real
 * rollback rather than a rejected outer promise.
 */
function withFailingMonsPutMany(base: StorageAdapter): StorageAdapter {
  return {
    init: () => base.init(),
    runs: base.runs,
    routes: base.routes,
    encounters: base.encounters,
    mons: {
      ...base.mons,
      restoreMany: () => Promise.reject(new Error("simulated write failure")),
    },
    deaths: base.deaths,
    fights: base.fights,
    sync: base.sync,
    transaction: (fn) => base.transaction((tx) => fn(withFailingMonsPutMany(tx))),
    exportAll: () => base.exportAll(),
    clear: () => base.clear(),
    deathsByFight: (fightId) => base.deathsByFight(fightId),
  };
}

describe("atomicity", () => {
  it("leaves the store completely unchanged when a write fails partway through an import", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const existing = await seedFullRun(adapter);

    const other = createMemoryAdapter();
    await other.init();
    await seedFullRun(other);
    const incomingBundle = await exportBundle(other);

    const failingAdapter = withFailingMonsPutMany(adapter);

    await expect(importBundle(failingAdapter, incomingBundle, "replace")).rejects.toThrow(
      "simulated write failure",
    );

    // Nothing was written, not even the pre-existing run that clear() had already removed
    // before the failure. A real rollback restores that too.
    expect(await adapter.runs.getAll()).toEqual([existing.run]);
    expect(await adapter.routes.getAll()).toEqual([existing.route]);
    expect(await adapter.mons.getAll()).toEqual([existing.mon]);
    expect(await adapter.deaths.getAll()).toEqual([existing.death]);
    expect(await adapter.fights.getAll()).toEqual([existing.fight]);
  });

  it.each<ImportMode>(["merge", "replace"])(
    "%s mode: a failure leaves the store unchanged even when only some tables had been written",
    async (mode) => {
      const adapter = createMemoryAdapter();
      await adapter.init();
      const existing = await seedFullRun(adapter);

      const other = createMemoryAdapter();
      await other.init();
      await seedFullRun(other);
      const incomingBundle = await exportBundle(other);

      const failingAdapter = withFailingMonsPutMany(adapter);

      await expect(importBundle(failingAdapter, incomingBundle, mode)).rejects.toThrow();

      expect(await adapter.runs.getAll()).toEqual([existing.run]);
      expect(await adapter.mons.getAll()).toEqual([existing.mon]);
    },
  );
});

describe("run outcome validation", () => {
  async function bundleWith(overrides: Partial<Run>, otherRunFight = false) {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const { run, fight } = await seedFullRun(adapter);
    const other = await adapter.runs.put(makeRunDraft({ name: "Other" }));
    const foreign = await adapter.fights.put(makeFightDraft(other.id));
    const bundle = await exportBundle(adapter);
    const target = otherRunFight ? foreign : fight;
    const resolved = { ...overrides };
    if (resolved.wipedAtFightId === "use-fight") {
      resolved.wipedAtFightId = target.id;
    }
    return {
      ...bundle,
      runs: bundle.runs.map((r) => (r.id === run.id ? { ...r, ...resolved } : r)),
    };
  }

  const finishedLost = {
    status: "finished",
    finishedAt: "2026-10-01T00:00:00.000Z",
    outcome: "lost",
  } as const;

  it("accepts a lost run that names a fight of its own run", async () => {
    const bundle = await bundleWith({ ...finishedLost, wipedAtFightId: "use-fight" });
    expect(parseBundle(JSON.stringify(bundle)).ok).toBe(true);
  });

  it("accepts a finished run with no outcome", async () => {
    const bundle = await bundleWith({ status: "finished", finishedAt: "2026-10-01T00:00:00.000Z" });
    expect(parseBundle(JSON.stringify(bundle)).ok).toBe(true);
  });

  it("rejects an outcome that is not won or lost", async () => {
    const bundle = await bundleWith({ ...finishedLost, outcome: "draw" as never });
    const result = parseBundle(JSON.stringify(bundle));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/outcome/);
  });

  it("rejects an active run that has an outcome", async () => {
    const bundle = await bundleWith({ status: "active", outcome: "won" });
    const result = parseBundle(JSON.stringify(bundle));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/active run/);
  });

  it("rejects a won run that names a fight", async () => {
    const bundle = await bundleWith({
      status: "finished",
      outcome: "won",
      wipedAtFightId: "use-fight",
    });
    const result = parseBundle(JSON.stringify(bundle));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/only allowed on a lost run/);
  });

  it("rejects a fight id that matches no fight", async () => {
    const bundle = await bundleWith({ ...finishedLost, wipedAtFightId: "missing" });
    const result = parseBundle(JSON.stringify(bundle));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/does not reference a fight/);
  });

  it("rejects a fight id that belongs to another run", async () => {
    const bundle = await bundleWith({ ...finishedLost, wipedAtFightId: "use-fight" }, true);
    const result = parseBundle(JSON.stringify(bundle));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/does not reference a fight/);
  });
});

function withoutStamps(row: object): Record<string, unknown> {
  const legacy: Record<string, unknown> = { ...row };
  delete legacy.ownerId;
  delete legacy.deletedAt;
  return legacy;
}

describe("owner and delete markers in backups", () => {
  it("upgrades a version 7 bundle by giving every row no owner and no marker", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    await seedFullRun(adapter);
    const bundle = await exportBundle(adapter);
    const v7 = {
      ...bundle,
      schemaVersion: 7,
      runs: bundle.runs.map(withoutStamps),
      routes: bundle.routes.map(withoutStamps),
      encounters: bundle.encounters.map(withoutStamps),
      mons: bundle.mons.map(withoutStamps),
      deaths: bundle.deaths.map(withoutStamps),
      fights: bundle.fights.map(withoutStamps),
    };

    const result = parseBundle(JSON.stringify(v7));

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bundle.schemaVersion).toBe(SCHEMA_VERSION);
      for (const rows of [
        result.bundle.runs,
        result.bundle.routes,
        result.bundle.mons,
        result.bundle.deaths,
        result.bundle.fights,
      ]) {
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ ownerId: null, deletedAt: null });
      }
    }
  });

  it("refuses a current bundle whose owner is not a string or null", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    await seedFullRun(adapter);
    const bundle = await exportBundle(adapter);
    const bad = { ...bundle, runs: bundle.runs.map((run) => ({ ...run, ownerId: 5 })) };

    expect(parseBundle(JSON.stringify(bad)).ok).toBe(false);
  });

  it("leaves a marked run and its rows out of an import", async () => {
    const source = createMemoryAdapter();
    await source.init();
    const { run, mon } = await seedFullRun(source);
    const bundle = await exportBundle(source);
    const marked: ExportBundle = {
      ...bundle,
      runs: bundle.runs.map((row) => ({ ...row, deletedAt: "2026-02-01T00:00:00.000Z" })),
      mons: bundle.mons.map((row) => ({ ...row, deletedAt: null })),
    };
    const target = createMemoryAdapter();
    await target.init();

    const summary = await importBundle(target, marked, "replace");

    expect(summary.imported).toEqual([]);
    expect(await target.runs.get(run.id)).toBeUndefined();
    expect(await target.mons.get(mon.id)).toBeUndefined();
    expect(await target.mons.getIncludingDeleted(mon.id)).toBeUndefined();
  });

  it("leaves a marked child row out of an import", async () => {
    const source = createMemoryAdapter();
    await source.init();
    const { run, route } = await seedFullRun(source);
    const bundle = await exportBundle(source);
    const marked: ExportBundle = {
      ...bundle,
      routes: bundle.routes.map((row) => ({ ...row, deletedAt: "2026-02-01T00:00:00.000Z" })),
    };
    const target = createMemoryAdapter();
    await target.init();

    await importBundle(target, marked, "replace");

    expect(await target.runs.get(run.id)).toBeDefined();
    expect(await target.routes.getIncludingDeleted(route.id)).toBeUndefined();
  });

  it("imports a foreign owner's rows as the user's own", async () => {
    const source = createMemoryAdapter();
    await source.init();
    const { run, mon } = await seedFullRun(source);
    const bundle = await exportBundle(source);
    const foreign: ExportBundle = {
      ...bundle,
      runs: bundle.runs.map((row) => ({ ...row, ownerId: "partner" })),
      mons: bundle.mons.map((row) => ({ ...row, ownerId: "partner" })),
    };
    const target = createMemoryAdapter();
    await target.init();

    await importBundle(target, foreign, "replace");

    expect((await target.runs.get(run.id))?.ownerId).toBeNull();
    expect((await target.mons.get(mon.id))?.ownerId).toBeNull();
    expect((await target.exportAll()).runs).toHaveLength(1);
  });

  it("brings a deleted run back when a backup holding it is merged", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const { run } = await seedFullRun(adapter);
    const backup = await exportBundle(adapter);
    await adapter.runs.delete(run.id);

    const preview = previewImport(backup, "merge", await adapter.runs.getAll());
    const summary = await importBundle(adapter, backup, "merge");

    expect(preview.toImport).toEqual([{ id: run.id, name: run.name }]);
    expect(summary.skipped).toEqual([]);
    expect((await adapter.runs.get(run.id))?.deletedAt).toBeNull();
  });

  it("never exports a delete marker", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const { run, route } = await seedFullRun(adapter);
    await adapter.routes.delete(route.id);
    await adapter.runs.delete(run.id);

    const bundle = await exportBundle(adapter);

    expect(bundle.runs).toEqual([]);
    expect(bundle.routes).toEqual([]);
  });
});
