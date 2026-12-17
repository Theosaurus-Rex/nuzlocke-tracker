import { describe, expect, it } from "vitest";

import { DEFAULT_RULES } from "@/domain/rules";
import type { Encounter } from "@/domain/types";

import { createMemoryAdapter } from "./memory-adapter";
import { persistLogEncounter, persistSetMissReason } from "./mutations";

async function seed() {
  const adapter = createMemoryAdapter();
  await adapter.init();
  const run = await adapter.runs.put({
    name: "Run",
    game: "heartgold",
    status: "active",
    rules: DEFAULT_RULES,
    finishedAt: null,
    outcome: null,
    wipedAtFightId: null,
  });
  const route = await adapter.routes.put({
    runId: run.id,
    name: "Route 29",
    order: 1,
    isCustom: false,
    gameRouteId: null,
  });
  return { adapter, run, route };
}

describe("logging a missed encounter", () => {
  it.each(["fainted", "fled"] as const)("stores the %s reason", async (missReason) => {
    const { adapter, run, route } = await seed();

    const { encounter } = await persistLogEncounter(adapter, {
      runId: run.id,
      routeId: route.id,
      outcome: "missed",
      speciesId: "rattata",
      missReason,
      existingEncounters: [],
    });

    expect((await adapter.encounters.get(encounter.id))?.missReason).toBe(missReason);
  });

  it("defaults to fainted when no reason is given", async () => {
    const { adapter, run, route } = await seed();

    const { encounter } = await persistLogEncounter(adapter, {
      runId: run.id,
      routeId: route.id,
      outcome: "missed",
      existingEncounters: [],
    });

    expect(encounter.missReason).toBe("fainted");
  });

  it("ignores a reason on a skipped encounter", async () => {
    const { adapter, run, route } = await seed();

    const { encounter } = await persistLogEncounter(adapter, {
      runId: run.id,
      routeId: route.id,
      outcome: "skipped",
      missReason: "fled",
      existingEncounters: [],
    });

    expect(encounter.missReason).toBeNull();
  });
});

describe("persistSetMissReason", () => {
  async function logged(outcome: "missed" | "skipped") {
    const { adapter, run, route } = await seed();
    const { encounter } = await persistLogEncounter(adapter, {
      runId: run.id,
      routeId: route.id,
      outcome,
      existingEncounters: [],
    });
    return { adapter, encounter };
  }

  it("changes the reason on a missed encounter", async () => {
    const { adapter, encounter } = await logged("missed");

    await persistSetMissReason(adapter, { encounterId: encounter.id, missReason: "fled" });

    expect((await adapter.encounters.get(encounter.id))?.missReason).toBe("fled");
  });

  it("rejects an encounter that was not missed, and changes nothing", async () => {
    const { adapter, encounter } = await logged("skipped");

    await expect(
      persistSetMissReason(adapter, { encounterId: encounter.id, missReason: "fled" }),
    ).rejects.toThrow(/not 'missed'/);

    const stored: Encounter | undefined = await adapter.encounters.get(encounter.id);
    expect(stored?.missReason).toBeNull();
  });

  it("rejects an encounter that no longer exists", async () => {
    const { adapter } = await seed();

    await expect(
      persistSetMissReason(adapter, { encounterId: "gone", missReason: "fled" }),
    ).rejects.toThrow(/no longer exists/);
  });
});
