import "fake-indexeddb/auto";

import Dexie from "dexie";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";

import {
  makeDeathDraft,
  makeEncounterDraft,
  makeFightDraft,
  makeMonDraft,
  makeRouteDraft,
  makeRunDraft,
} from "@/test/factories";

import { runAdapterContractTests } from "./adapter.contract";
import { createDexieAdapter } from "./dexie-adapter";

let counter = 0;

// Each test gets a fresh in-memory IndexedDB, so state cannot leak and no database is ever
// deleted while a connection to it is open.
beforeEach(() => {
  Dexie.dependencies.indexedDB = new IDBFactory();
});

runAdapterContractTests("DexieAdapter", async () => {
  counter += 1;
  const adapter = createDexieAdapter(`nuzlocke-tracker-test-${counter}`);
  await adapter.init();
  return adapter;
});

describe("DexieAdapter upgrade to version 2", () => {
  const STORES = {
    runs: "id, status",
    routes: "id, runId",
    encounters: "id, runId, routeId, monId",
    mons: "id, runId, status, encounterId",
    deaths: "id, runId, monId, cause.fightId",
    fights: "id, runId, status",
  };

  async function seedV1(name: string, moves: unknown[]): Promise<void> {
    const legacy = new Dexie(name);
    legacy.version(1).stores(STORES);
    await legacy.table("mons").add({
      ...makeMonDraft("run-1"),
      id: "mon-1",
      moves,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    });
    legacy.close();
  }

  it("pads a mon's moves to four slots and leaves updatedAt alone", async () => {
    await seedV1("upgrade-test-1", ["tackle", "leer"]);
    const adapter = createDexieAdapter("upgrade-test-1");
    await adapter.init();

    const mon = await adapter.mons.get("mon-1");

    expect(mon?.moves).toEqual(["tackle", "leer", null, null]);
    expect(mon?.updatedAt).toBe("2026-01-02T00:00:00.000Z");
  });

  it("leaves a mon that already has four slots as it was", async () => {
    await seedV1("upgrade-test-2", ["tackle", null, "ember", null]);
    const adapter = createDexieAdapter("upgrade-test-2");
    await adapter.init();

    expect((await adapter.mons.get("mon-1"))?.moves).toEqual(["tackle", null, "ember", null]);
  });
});

describe("DexieAdapter upgrade to version 5", () => {
  it("gives every row of every table no owner and no delete marker", async () => {
    const legacy = new Dexie("upgrade-test-5");
    legacy.version(4).stores({
      runs: "id, status",
      routes: "id, runId",
      encounters: "id, runId, routeId, monId",
      mons: "id, runId, status, encounterId",
      deaths: "id, runId, monId, cause.fightId",
      fights: "id, runId, status",
    });
    const stamps = { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z" };
    await legacy.table("runs").add({ ...makeRunDraft(), id: "run-1", ...stamps });
    await legacy.table("routes").add({ ...makeRouteDraft("run-1"), id: "route-1", ...stamps });
    await legacy.table("mons").add({ ...makeMonDraft("run-1"), id: "mon-1", ...stamps });
    await legacy.table("deaths").add({ ...makeDeathDraft("run-1", "mon-1"), id: "d-1", ...stamps });
    await legacy.table("fights").add({ ...makeFightDraft("run-1"), id: "f-1", ...stamps });
    await legacy
      .table("encounters")
      .add({ ...makeEncounterDraft("run-1", "route-1"), id: "e-1", ...stamps });
    legacy.close();

    const adapter = createDexieAdapter("upgrade-test-5");
    await adapter.init();

    const rows = [
      await adapter.runs.get("run-1"),
      await adapter.routes.get("route-1"),
      await adapter.encounters.get("e-1"),
      await adapter.mons.get("mon-1"),
      await adapter.deaths.get("d-1"),
      await adapter.fights.get("f-1"),
    ];
    for (const row of rows) {
      expect(row).toMatchObject({ ownerId: null, deletedAt: null });
      expect(row?.updatedAt).toBe("2026-01-02T00:00:00.000Z");
    }
  });
});

describe("DexieAdapter sync bookkeeping across a restart", () => {
  it("keeps the cursor and the log after the database is closed and reopened", async () => {
    const name = "nuzlocke-tracker-restart";
    const first = createDexieAdapter(name);
    await first.init();
    await first.runs.put(makeRunDraft({ id: "r1" }));
    await first.sync.setCursor("cursor-1");
    (first as unknown as { db: Dexie }).db.close();

    const second = createDexieAdapter(name);
    await second.init();
    expect(await second.sync.getCursor()).toBe("cursor-1");
    expect((await second.sync.pending()).map(({ row }) => row.id)).toEqual(["r1"]);
  });
});
