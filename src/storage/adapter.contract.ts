/**
 * Reusable contract test suite for StorageAdapter, named `.contract.ts` so Vitest does not
 * collect it directly. Test files invoke it themselves. Every assertion targets the promises
 * StorageAdapter's interface makes, not one implementation's internals.
 */

import { describe, it, expect, beforeEach } from "vitest";

import type { Run, Route, Cause } from "@/domain/types";
import { SCHEMA_VERSION, isExportBundle } from "@/domain/schema";
import {
  makeDeathDraft,
  makeEncounterDraft,
  makeFightDraft,
  makeMonDraft,
  makeRouteDraft,
  makeRunDraft,
} from "@/test/factories";

import type { StorageAdapter } from "./adapter";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A short, real delay so two `put`s land in different milliseconds, without mocking the clock
 * (fake timers risk interfering with the Dexie-backed adapter). */
function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 5));
}

export function runAdapterContractTests(
  name: string,
  createAdapter: () => Promise<StorageAdapter>,
): void {
  describe(name, () => {
    let adapter: StorageAdapter;

    beforeEach(async () => {
      adapter = await createAdapter();
    });

    describe("get", () => {
      it("returns undefined for an unknown id", async () => {
        expect(await adapter.runs.get("does-not-exist")).toBeUndefined();
      });
    });

    describe("put", () => {
      it("assigns a uuid when none is given", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        expect(run.id).toMatch(UUID_PATTERN);
      });

      it("preserves a supplied id", async () => {
        const run = await adapter.runs.put(makeRunDraft({ id: "run-fixed-id" }));
        expect(run.id).toBe("run-fixed-id");
      });

      it("stamps updatedAt on write and recovers createdAt from the stored row when the update draft carries no timestamps", async () => {
        // transitions.ts returns Draft<T> with no timestamps, the real write path. Spreading a
        // full row here would let the draft carry createdAt itself, passing even if the adapter
        // never consulted the stored row.
        const first = await adapter.runs.put(makeRunDraft({ id: "run-1" }));
        await tick();
        const second = await adapter.runs.put({
          id: "run-1",
          ...makeRunDraft({ name: "Renamed Run" }),
        });

        expect(second.createdAt).toBe(first.createdAt);
        expect(second.updatedAt > first.updatedAt).toBe(true);
        expect(second.name).toBe("Renamed Run");
      });

      it("recovers createdAt from the stored row for mons, matching what catchEncounter actually returns", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        const first = await adapter.mons.put(makeMonDraft(run.id, { id: "mon-1" }));
        await tick();
        const second = await adapter.mons.put({
          id: "mon-1",
          ...makeMonDraft(run.id, { level: 6 }),
        });

        expect(second.createdAt).toBe(first.createdAt);
        expect(second.updatedAt > first.updatedAt).toBe(true);
        expect(second.level).toBe(6);
      });

      it("ignores a supplied createdAt on update, preserving the stored row's original", async () => {
        // A caller can supply createdAt on update. The stored row's original must always win.
        // Uses a deliberately wrong value so a pass proves it's discarded, not accepted by
        // coincidence.
        const first = await adapter.runs.put(makeRunDraft({ id: "run-1" }));
        await tick();
        const second = await adapter.runs.put({
          ...first,
          createdAt: "1999-01-01T00:00:00.000Z",
          name: "Renamed Again",
        });

        expect(second.createdAt).toBe(first.createdAt);
        expect(second.createdAt).not.toBe("1999-01-01T00:00:00.000Z");
      });

      it("ignores a supplied updatedAt on update, always stamping the current time", async () => {
        // Import replays whole rows carrying an old updatedAt. put must stamp fresh regardless,
        // so this proves the stale value is discarded, not accepted because it happened to be
        // unset.
        const first = await adapter.runs.put(makeRunDraft({ id: "run-1" }));
        await tick();
        const second = await adapter.runs.put({
          ...first,
          updatedAt: "1999-01-01T00:00:00.000Z",
          name: "Renamed Again",
        });

        expect(second.updatedAt).not.toBe("1999-01-01T00:00:00.000Z");
        expect(second.updatedAt > first.updatedAt).toBe(true);
      });

      it("ignores a supplied updatedAt on insert, always stamping the current time", async () => {
        // The insert half: a brand-new id whose draft already carries a stale updatedAt must
        // still be stamped fresh.
        const run = await adapter.runs.put(
          makeRunDraft({ id: "run-imported", updatedAt: "1999-01-01T00:00:00.000Z" }),
        );

        expect(run.updatedAt).not.toBe("1999-01-01T00:00:00.000Z");
      });

      it("is an upsert: putting the same id twice yields one row with the later values", async () => {
        await adapter.runs.put(makeRunDraft({ id: "run-1", name: "First Name" }));
        await adapter.runs.put(makeRunDraft({ id: "run-1", name: "Second Name" }));

        const all = await adapter.runs.getAll();
        expect(all).toHaveLength(1);
        expect(all[0]?.name).toBe("Second Name");
      });
    });

    describe("putMany", () => {
      it("round-trips all rows", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        const results = await adapter.routes.putMany([
          makeRouteDraft(run.id, { id: "route-1", order: 1 }),
          makeRouteDraft(run.id, { id: "route-2", order: 2 }),
          makeRouteDraft(run.id, { id: "route-3", order: 3 }),
        ]);

        expect(results.map((route) => route.id)).toEqual(["route-1", "route-2", "route-3"]);
        expect(await adapter.routes.getAll()).toHaveLength(3);
      });
    });

    describe("restoreMany", () => {
      // put always re-stamps updatedAt. restoreMany never does. The put tests above stay as the
      // other half of this contract, so a future edit can't quietly merge the two semantics.

      it("preserves id, createdAt and updatedAt exactly, including a deliberately old updatedAt", async () => {
        const run: Run = {
          id: "run-1",
          createdAt: "2019-01-01T00:00:00.000Z",
          updatedAt: "2020-01-01T00:00:00.000Z",
          ownerId: null,
          deletedAt: null,
          ...makeRunDraft(),
        };

        const [result] = await adapter.runs.restoreMany([run]);

        expect(result).toEqual(run);
        expect(await adapter.runs.get("run-1")).toEqual(run);
      });

      it("is an upsert: restoring over an existing id replaces it and keeps the incoming timestamps", async () => {
        const first = await adapter.runs.put(makeRunDraft({ id: "run-1" }));
        const replacement: Run = {
          ...first,
          name: "Restored Name",
          createdAt: "2018-01-01T00:00:00.000Z",
          updatedAt: "2019-06-01T00:00:00.000Z",
        };

        const [result] = await adapter.runs.restoreMany([replacement]);

        expect(result).toEqual(replacement);
        const stored = await adapter.runs.get("run-1");
        expect(stored).toEqual(replacement);
        expect(stored?.createdAt).toBe("2018-01-01T00:00:00.000Z");
        expect(stored?.updatedAt).toBe("2019-06-01T00:00:00.000Z");

        const all = await adapter.runs.getAll();
        expect(all).toHaveLength(1);
      });

      it("stores a copy: mutating the caller's row after restoreMany does not change what was stored", async () => {
        const row: Run = {
          id: "run-1",
          createdAt: "2019-01-01T00:00:00.000Z",
          updatedAt: "2020-01-01T00:00:00.000Z",
          ownerId: null,
          deletedAt: null,
          ...makeRunDraft(),
        };

        await adapter.runs.restoreMany([row]);
        row.name = "Mutated After Restore";

        const stored = await adapter.runs.get("run-1");
        expect(stored?.name).toBe("Test Run");
      });

      it("throws naming the field and the row id when id is missing", async () => {
        const row = {
          ...makeRunDraft(),
          createdAt: "2020-01-01T00:00:00.000Z",
          updatedAt: "2020-01-01T00:00:00.000Z",
        } as unknown as Run;

        await expect(adapter.runs.restoreMany([row])).rejects.toThrow(/"id"/);
      });

      it("throws naming the field and the row id when createdAt is missing", async () => {
        const row = {
          id: "run-missing-createdAt",
          ...makeRunDraft(),
          updatedAt: "2020-01-01T00:00:00.000Z",
        } as unknown as Run;

        await expect(adapter.runs.restoreMany([row])).rejects.toThrow(
          /run-missing-createdAt.*"createdAt"/,
        );
      });

      it("throws naming the field and the row id when updatedAt is missing", async () => {
        const row = {
          id: "run-missing-updatedAt",
          createdAt: "2020-01-01T00:00:00.000Z",
          ...makeRunDraft(),
        } as unknown as Run;

        await expect(adapter.runs.restoreMany([row])).rejects.toThrow(
          /run-missing-updatedAt.*"updatedAt"/,
        );
      });
    });

    describe("getAll / delete", () => {
      it("getAll returns everything; delete removes one and leaves the rest", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        await adapter.routes.putMany([
          makeRouteDraft(run.id, { id: "route-1" }),
          makeRouteDraft(run.id, { id: "route-2" }),
          makeRouteDraft(run.id, { id: "route-3" }),
        ]);

        await adapter.routes.delete("route-2");

        const remaining = await adapter.routes.getAll();
        expect(remaining.map((route) => route.id).sort()).toEqual(["route-1", "route-3"]);
      });
    });

    describe("where", () => {
      it("filters mons by runId", async () => {
        const runA = await adapter.runs.put(makeRunDraft());
        const runB = await adapter.runs.put(makeRunDraft());
        const monA = await adapter.mons.put(makeMonDraft(runA.id, { id: "mon-a" }));
        await adapter.mons.put(makeMonDraft(runB.id, { id: "mon-b" }));

        expect(await adapter.mons.where("runId", runA.id)).toEqual([monA]);
      });

      it("filters mons by status", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        const partyMon = await adapter.mons.put(
          makeMonDraft(run.id, { id: "mon-party", status: "party" }),
        );
        await adapter.mons.put(
          makeMonDraft(run.id, { id: "mon-box", status: "box", partySlot: null }),
        );

        expect(await adapter.mons.where("status", "party")).toEqual([partyMon]);
      });

      it("filters encounters by routeId", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        const encounterOnRoute = await adapter.encounters.put(
          makeEncounterDraft(run.id, "route-1", { id: "enc-a" }),
        );
        await adapter.encounters.put(makeEncounterDraft(run.id, "route-2", { id: "enc-b" }));

        expect(await adapter.encounters.where("routeId", "route-1")).toEqual([encounterOnRoute]);
      });

      it("returns [] when nothing matches", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        await adapter.mons.put(makeMonDraft(run.id));

        expect(await adapter.mons.where("runId", "no-such-run")).toEqual([]);
      });

      it("rejects null on an indexed nullable field: IndexedDB cannot index null", async () => {
        // The in-memory adapter could otherwise match rows whose field is null, while IndexedDB
        // never indexes them. Two adapters silently disagreeing is exactly what this suite
        // exists to catch.
        const run = await adapter.runs.put(makeRunDraft());
        await adapter.mons.put(makeMonDraft(run.id, { encounterId: null }));

        await expect(adapter.mons.where("encounterId", null)).rejects.toThrow(/null/i);
      });
    });

    describe("transaction", () => {
      it("commits every write when the callback resolves", async () => {
        const run = await adapter.runs.put(makeRunDraft());

        await adapter.transaction(async (tx) => {
          await tx.encounters.put(
            makeEncounterDraft(run.id, "route-1", {
              id: "enc-1",
              status: "caught",
              monId: "mon-1",
            }),
          );
          await tx.mons.put(makeMonDraft(run.id, { id: "mon-1" }));
        });

        expect(await adapter.encounters.get("enc-1")).toBeDefined();
        expect(await adapter.mons.get("mon-1")).toBeDefined();
      });

      it("rolls back every write when the callback throws, leaving the store exactly as it was", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        const encounterBefore = await adapter.encounters.put(
          makeEncounterDraft(run.id, "route-1", { id: "enc-1", status: "open" }),
        );

        await expect(
          adapter.transaction(async (tx) => {
            // Mirrors catchEncounter: an encounter update and a new mon, together.
            await tx.encounters.put({ ...encounterBefore, status: "caught", monId: "mon-1" });
            await tx.mons.put(makeMonDraft(run.id, { id: "mon-1" }));
            throw new Error("simulated failure mid-transaction");
          }),
        ).rejects.toThrow("simulated failure mid-transaction");

        expect(await adapter.mons.get("mon-1")).toBeUndefined();
        expect(await adapter.encounters.get("enc-1")).toEqual(encounterBefore);
        expect(await adapter.encounters.getAll()).toEqual([encounterBefore]);
        expect(await adapter.mons.getAll()).toEqual([]);
      });

      it("rolls back an earlier write when a later one rejects of its own accord", async () => {
        await expect(
          adapter.transaction(async (tx) => {
            // Mirrors persistCreateRun: a run, then its routes. The rejection comes from inside
            // the adapter rather than a throw in the callback, which is the shape a caller
            // actually hits.
            const run = await tx.runs.put(makeRunDraft());
            await tx.routes.restoreMany([
              { ...makeRouteDraft(run.id), createdAt: "", updatedAt: "" } as Route,
            ]);
          }),
        ).rejects.toThrow(/missing "id"/);

        expect(await adapter.runs.getAll()).toEqual([]);
        expect(await adapter.routes.getAll()).toEqual([]);
      });
    });

    describe("exportAll", () => {
      it("returns schemaVersion, exportedAt and every row per table", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        const route = await adapter.routes.put(makeRouteDraft(run.id));

        const bundle = await adapter.exportAll();

        expect(bundle.schemaVersion).toBe(SCHEMA_VERSION);
        expect(typeof bundle.exportedAt).toBe("string");
        expect(bundle.runs).toEqual([run]);
        expect(bundle.routes).toEqual([route]);
        expect(bundle.encounters).toEqual([]);
        expect(bundle.mons).toEqual([]);
        expect(bundle.deaths).toEqual([]);
        expect(bundle.fights).toEqual([]);
      });

      it("output satisfies isExportBundle", async () => {
        await adapter.runs.put(makeRunDraft());

        expect(isExportBundle(await adapter.exportAll())).toBe(true);
      });
    });

    describe("clear", () => {
      it("empties every table", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        await adapter.routes.put(makeRouteDraft(run.id));
        await adapter.encounters.put(makeEncounterDraft(run.id, "route-1"));
        await adapter.mons.put(makeMonDraft(run.id));
        await adapter.deaths.put(makeDeathDraft(run.id, "mon-1"));
        await adapter.fights.put(makeFightDraft(run.id));

        await adapter.clear();

        expect(await adapter.runs.getAll()).toEqual([]);
        expect(await adapter.routes.getAll()).toEqual([]);
        expect(await adapter.encounters.getAll()).toEqual([]);
        expect(await adapter.mons.getAll()).toEqual([]);
        expect(await adapter.deaths.getAll()).toEqual([]);
        expect(await adapter.fights.getAll()).toEqual([]);
      });
    });

    describe("deathsByFight", () => {
      it("returns only trainer deaths matching the fight, excluding wild/status/other and other fights", async () => {
        const run = await adapter.runs.put(makeRunDraft());

        const matching = await adapter.deaths.put(
          makeDeathDraft(run.id, "mon-1", {
            cause: {
              type: "trainer",
              fightId: "fight-1",
              trainerName: null,
              species: "spearow",
              level: 12,
              move: "Peck",
            },
          }),
        );
        await adapter.deaths.put(
          makeDeathDraft(run.id, "mon-2", {
            cause: {
              type: "trainer",
              fightId: "fight-2",
              trainerName: null,
              species: "rattata",
              level: 12,
              move: "Tackle",
            },
          }),
        );
        await adapter.deaths.put(
          makeDeathDraft(run.id, "mon-3", {
            cause: { type: "wild", species: "geodude", level: 10, move: "Rock Throw" },
          }),
        );
        await adapter.deaths.put(
          makeDeathDraft(run.id, "mon-4", {
            cause: { type: "status", status: "poison" },
          }),
        );
        await adapter.deaths.put(
          makeDeathDraft(run.id, "mon-5", {
            cause: { type: "other", detail: "walked into a wall" },
          }),
        );

        expect(await adapter.deathsByFight("fight-1")).toEqual([matching]);
      });

      it("returns [] when no death matches the fight", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        await adapter.deaths.put(
          makeDeathDraft(run.id, "mon-1", {
            cause: { type: "wild", species: "geodude", level: 10, move: "Rock Throw" },
          }),
        );

        expect(await adapter.deathsByFight("fight-404")).toEqual([]);
      });

      it("excludes a non-trainer cause carrying a stray fightId, as a malformed JSON import could produce", async () => {
        // Cause's type system forbids this shape, but isExportBundle only validates the
        // envelope, not individual rows, so a hand-edited import can still produce it. Without
        // the cause.type === 'trainer' filter, the sparse fightId index would match this row.
        const run = await adapter.runs.put(makeRunDraft());

        const matching = await adapter.deaths.put(
          makeDeathDraft(run.id, "mon-1", {
            cause: {
              type: "trainer",
              fightId: "fight-1",
              trainerName: null,
              species: "spearow",
              level: 12,
              move: "Peck",
            },
          }),
        );
        await adapter.deaths.put(
          makeDeathDraft(run.id, "mon-2", {
            cause: { type: "status", status: "poison", fightId: "fight-1" } as unknown as Cause,
          }),
        );

        expect(await adapter.deathsByFight("fight-1")).toEqual([matching]);
      });
    });

    describe("owner", () => {
      it("defaults ownerId and deletedAt to null on put", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        expect(run.ownerId).toBeNull();
        expect(run.deletedAt).toBeNull();
      });

      it("keeps an existing row's ownerId when the draft has none", async () => {
        const first = await adapter.runs.put(makeRunDraft({ id: "run-1" }));
        await adapter.runs.restoreMany([{ ...first, ownerId: "partner" }]);
        const updated = await adapter.runs.put(makeRunDraft({ id: "run-1", name: "Renamed" }));
        expect(updated.ownerId).toBe("partner");
        expect((await adapter.runs.get("run-1"))?.ownerId).toBe("partner");
      });
    });

    describe("delete markers", () => {
      it("leaves a marker with a fresh updatedAt", async () => {
        const run = await adapter.runs.put(makeRunDraft({ id: "run-1" }));
        await tick();
        await adapter.runs.delete("run-1");
        const marker = await adapter.runs.getIncludingDeleted("run-1");
        expect(marker?.deletedAt).toEqual(expect.any(String));
        expect(marker?.updatedAt).toBe(marker?.deletedAt);
        expect((marker?.updatedAt ?? "") > run.updatedAt).toBe(true);
        expect(marker?.name).toBe(run.name);
      });

      it("hides deleted rows from get, getAll and where", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        const keep = await adapter.routes.put(makeRouteDraft(run.id));
        const gone = await adapter.routes.put(makeRouteDraft(run.id));
        await adapter.routes.delete(gone.id);
        expect(await adapter.routes.get(gone.id)).toBeUndefined();
        expect(await adapter.routes.getAll()).toEqual([keep]);
        expect(await adapter.routes.where("runId", run.id)).toEqual([keep]);
      });

      it("hides deleted deaths from deathsByFight", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        const death = await adapter.deaths.put(
          makeDeathDraft(run.id, "mon-1", {
            cause: {
              type: "trainer",
              fightId: "fight-1",
              trainerName: null,
              species: "spearow",
              level: 12,
              move: null,
            },
          }),
        );
        await adapter.deaths.delete(death.id);
        expect(await adapter.deathsByFight("fight-1")).toEqual([]);
      });

      it("changes nothing when the id is missing or already deleted", async () => {
        await adapter.runs.put(makeRunDraft({ id: "run-1" }));
        await adapter.runs.delete("run-1");
        const first = await adapter.runs.getIncludingDeleted("run-1");
        await tick();
        await adapter.runs.delete("run-1");
        await adapter.runs.delete("never-existed");
        expect(await adapter.runs.getIncludingDeleted("run-1")).toEqual(first);
        expect(await adapter.runs.getIncludingDeleted("never-existed")).toBeUndefined();
      });

      it("revives a deleted id on put and keeps its createdAt", async () => {
        const run = await adapter.runs.put(makeRunDraft({ id: "run-1" }));
        await adapter.runs.delete("run-1");
        const revived = await adapter.runs.put(makeRunDraft({ id: "run-1", name: "Back" }));
        expect(revived.deletedAt).toBeNull();
        expect(revived.createdAt).toBe(run.createdAt);
        expect((await adapter.runs.get("run-1"))?.name).toBe("Back");
      });

      it("keeps a delete marker that restoreMany is given", async () => {
        const run = await adapter.runs.put(makeRunDraft({ id: "run-1" }));
        await adapter.runs.restoreMany([{ ...run, deletedAt: "2020-01-01T00:00:00.000Z" }]);
        expect(await adapter.runs.get("run-1")).toBeUndefined();
        expect((await adapter.runs.getIncludingDeleted("run-1"))?.deletedAt).toBe(
          "2020-01-01T00:00:00.000Z",
        );
      });

      it("fills a missing ownerId and deletedAt with null on restoreMany", async () => {
        const run = await adapter.runs.put(makeRunDraft({ id: "run-1" }));
        const legacy = { ...run } as Partial<Run>;
        delete legacy.ownerId;
        delete legacy.deletedAt;
        const [restored] = await adapter.runs.restoreMany([legacy as Run]);
        expect(restored?.ownerId).toBeNull();
        expect(restored?.deletedAt).toBeNull();
      });

      it("clear hides every row but keeps markers", async () => {
        const run = await adapter.runs.put(makeRunDraft());
        const route = await adapter.routes.put(makeRouteDraft(run.id));
        await adapter.clear();
        expect(await adapter.runs.getAll()).toEqual([]);
        expect(await adapter.routes.getAll()).toEqual([]);
        expect((await adapter.runs.getIncludingDeleted(run.id))?.deletedAt).toEqual(
          expect.any(String),
        );
        expect((await adapter.routes.getIncludingDeleted(route.id))?.deletedAt).toEqual(
          expect.any(String),
        );
      });

      it("exportAll leaves out deleted rows and rows with an owner", async () => {
        const mine = await adapter.runs.put(makeRunDraft({ id: "mine" }));
        const gone = await adapter.runs.put(makeRunDraft({ id: "gone" }));
        await adapter.runs.delete(gone.id);
        await adapter.runs.restoreMany([{ ...mine, id: "theirs", ownerId: "partner" }]);
        const bundle = await adapter.exportAll();
        expect(bundle.runs.map((run) => run.id)).toEqual(["mine"]);
      });

      it("rolls a delete back when its transaction throws", async () => {
        await adapter.runs.put(makeRunDraft({ id: "run-1" }));
        await expect(
          adapter.transaction(async (tx) => {
            await tx.runs.delete("run-1");
            throw new Error("boom");
          }),
        ).rejects.toThrow("boom");
        expect((await adapter.runs.get("run-1"))?.deletedAt).toBeNull();
      });
    });

    describe("sync log", () => {
      const keys = async () =>
        (await adapter.sync.pending()).map(({ table, row }) => `${table}:${row.id}`).sort();

      it("starts empty", async () => {
        expect(await adapter.sync.pending()).toEqual([]);
      });

      it("logs rows written by put and putMany", async () => {
        await adapter.runs.put(makeRunDraft({ id: "r1" }));
        await adapter.routes.putMany([
          makeRouteDraft("r1", { id: "a" }),
          makeRouteDraft("r1", { id: "b" }),
        ]);
        expect(await keys()).toEqual(["routes:a", "routes:b", "runs:r1"]);
      });

      it("logs rows written by restoreMany", async () => {
        const run = await adapter.runs.put(makeRunDraft({ id: "r1" }));
        await adapter.sync.confirmPush([{ table: "runs", id: "r1", updatedAt: run.updatedAt }]);
        await adapter.runs.restoreMany([{ ...run, id: "r2" }]);
        expect(await keys()).toEqual(["runs:r2"]);
      });

      it("keeps one entry per row and reports its current state", async () => {
        await adapter.runs.put(makeRunDraft({ id: "r1", name: "First" }));
        await tick();
        const second = await adapter.runs.put({ id: "r1", ...makeRunDraft({ name: "Second" }) });
        const pending = await adapter.sync.pending();
        expect(pending).toHaveLength(1);
        expect(pending[0]?.row).toEqual(second);
      });

      it("logs a delete and reports the marker", async () => {
        const run = await adapter.runs.put(makeRunDraft({ id: "r1" }));
        await adapter.sync.confirmPush([{ table: "runs", id: "r1", updatedAt: run.updatedAt }]);
        expect(await adapter.sync.pending()).toEqual([]);
        await tick();
        await adapter.runs.delete("r1");
        const pending = await adapter.sync.pending();
        expect(pending).toHaveLength(1);
        expect(pending[0]?.row.deletedAt).toEqual(expect.any(String));
      });

      it("logs every live row cleared", async () => {
        await adapter.runs.put(makeRunDraft({ id: "r1" }));
        await adapter.routes.put(makeRouteDraft("r1", { id: "a" }));
        const pushed = await adapter.sync.pending();
        await adapter.sync.confirmPush(
          pushed.map(({ table, row }) => ({ table, id: row.id, updatedAt: row.updatedAt })),
        );
        await tick();
        await adapter.clear();
        expect(await keys()).toEqual(["routes:a", "runs:r1"]);
      });

      it("drops log entries when their transaction throws", async () => {
        const run = await adapter.runs.put(makeRunDraft({ id: "r1" }));
        await adapter.sync.confirmPush([{ table: "runs", id: "r1", updatedAt: run.updatedAt }]);
        await expect(
          adapter.transaction(async (tx) => {
            await tx.runs.put({ ...run, name: "Edited" });
            throw new Error("boom");
          }),
        ).rejects.toThrow("boom");
        expect(await adapter.sync.pending()).toEqual([]);
      });

      it("keeps log entries when their transaction commits", async () => {
        await adapter.transaction(async (tx) => {
          await tx.runs.put(makeRunDraft({ id: "r1" }));
        });
        expect(await keys()).toEqual(["runs:r1"]);
      });

      it("is not part of the export", async () => {
        await adapter.runs.put(makeRunDraft({ id: "r1" }));
        expect(Object.keys(await adapter.exportAll()).sort()).toEqual([
          "deaths",
          "encounters",
          "exportedAt",
          "fights",
          "mons",
          "routes",
          "runs",
          "schemaVersion",
        ]);
      });

      describe("confirmPush", () => {
        it("clears the entry of a row that has not changed since", async () => {
          const run = await adapter.runs.put(makeRunDraft({ id: "r1" }));
          await adapter.sync.confirmPush([{ table: "runs", id: "r1", updatedAt: run.updatedAt }]);
          expect(await adapter.sync.pending()).toEqual([]);
          expect(await adapter.runs.get("r1")).toEqual(run);
        });

        it("keeps the entry of a row edited after it was sent", async () => {
          const sent = await adapter.runs.put(makeRunDraft({ id: "r1" }));
          await tick();
          await adapter.runs.put({ id: "r1", ...makeRunDraft({ name: "Edited" }) });
          await adapter.sync.confirmPush([{ table: "runs", id: "r1", updatedAt: sent.updatedAt }]);
          expect(await keys()).toEqual(["runs:r1"]);
        });

        it("removes a confirmed delete marker from the table", async () => {
          await adapter.runs.put(makeRunDraft({ id: "r1" }));
          await tick();
          await adapter.runs.delete("r1");
          const [marker] = await adapter.sync.pending();
          await adapter.sync.confirmPush([
            { table: "runs", id: "r1", updatedAt: marker!.row.updatedAt },
          ]);
          expect(await adapter.sync.pending()).toEqual([]);
          expect(await adapter.runs.getIncludingDeleted("r1")).toBeUndefined();
        });

        it("keeps a delete marker edited after it was sent", async () => {
          const run = await adapter.runs.put(makeRunDraft({ id: "r1" }));
          await tick();
          await adapter.runs.delete("r1");
          const [marker] = await adapter.sync.pending();
          await tick();
          await adapter.runs.put({ ...run, id: "r1" });
          await adapter.sync.confirmPush([
            { table: "runs", id: "r1", updatedAt: marker!.row.updatedAt },
          ]);
          expect(await adapter.runs.get("r1")).toBeDefined();
          expect(await keys()).toEqual(["runs:r1"]);
        });

        it("does not purge a live row", async () => {
          const run = await adapter.runs.put(makeRunDraft({ id: "r1" }));
          await adapter.sync.confirmPush([{ table: "runs", id: "r1", updatedAt: run.updatedAt }]);
          expect(await adapter.runs.getIncludingDeleted("r1")).toBeDefined();
        });
      });

      describe("applyPull", () => {
        it("writes a row with no local copy, verbatim and unlogged", async () => {
          const source = await adapter.runs.put(makeRunDraft({ id: "r1" }));
          const incoming = { ...source, id: "r2", updatedAt: "2030-01-01T00:00:00.000Z" };
          await adapter.sync.confirmPush([
            { table: "runs", id: "r1", updatedAt: source.updatedAt },
          ]);
          expect(await adapter.sync.applyPull("runs", [incoming])).toBe(1);
          expect(await adapter.runs.get("r2")).toEqual(incoming);
          expect(await adapter.sync.pending()).toEqual([]);
        });

        it("overwrites a strictly older local row and leaves its log entry alone", async () => {
          const local = await adapter.runs.put(makeRunDraft({ id: "r1", name: "Local" }));
          const incoming = {
            ...local,
            name: "Remote",
            updatedAt: "2030-01-01T00:00:00.000Z",
          };
          expect(await adapter.sync.applyPull("runs", [incoming])).toBe(1);
          expect(await adapter.runs.get("r1")).toEqual(incoming);
          expect(await keys()).toEqual(["runs:r1"]);
        });

        it("does not log an overwritten row that was already confirmed", async () => {
          const local = await adapter.runs.put(makeRunDraft({ id: "r1" }));
          await adapter.sync.confirmPush([{ table: "runs", id: "r1", updatedAt: local.updatedAt }]);
          await adapter.sync.applyPull("runs", [
            { ...local, name: "Remote", updatedAt: "2030-01-01T00:00:00.000Z" },
          ]);
          expect(await adapter.sync.pending()).toEqual([]);
        });

        it("ignores a row with an equal updatedAt", async () => {
          const local = await adapter.runs.put(makeRunDraft({ id: "r1", name: "Local" }));
          expect(await adapter.sync.applyPull("runs", [{ ...local, name: "Remote" }])).toBe(0);
          expect((await adapter.runs.get("r1"))?.name).toBe("Local");
        });

        it("ignores an older row", async () => {
          const local = await adapter.runs.put(makeRunDraft({ id: "r1", name: "Local" }));
          const stale = { ...local, name: "Remote", updatedAt: "2000-01-01T00:00:00.000Z" };
          expect(await adapter.sync.applyPull("runs", [stale])).toBe(0);
          expect((await adapter.runs.get("r1"))?.name).toBe("Local");
          expect(await keys()).toEqual(["runs:r1"]);
        });

        it("applies a pulled delete marker", async () => {
          const local = await adapter.runs.put(makeRunDraft({ id: "r1" }));
          await adapter.sync.applyPull("runs", [
            {
              ...local,
              deletedAt: "2030-01-01T00:00:00.000Z",
              updatedAt: "2030-01-01T00:00:00.000Z",
            },
          ]);
          expect(await adapter.runs.get("r1")).toBeUndefined();
        });
      });

      describe("cursor", () => {
        it("is null until set, then returns the last value set", async () => {
          expect(await adapter.sync.getCursor()).toBeNull();
          await adapter.sync.setCursor("a");
          await adapter.sync.setCursor("b");
          expect(await adapter.sync.getCursor()).toBe("b");
        });

        it("is not part of a rolled-back transaction", async () => {
          await adapter.sync.setCursor("a");
          await expect(
            adapter.transaction(async (tx) => {
              await tx.sync.setCursor("b");
              throw new Error("boom");
            }),
          ).rejects.toThrow("boom");
          expect(await adapter.sync.getCursor()).toBe("a");
        });
      });
    });
  });
}
