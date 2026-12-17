import { describe, expect, it } from "vitest";

import { makeFightDraft, makeRunDraft } from "@/test/factories";

import { createMemoryAdapter } from "./memory-adapter";
import { persistFinishRun } from "./mutations";

async function seed() {
  const adapter = createMemoryAdapter();
  await adapter.init();
  const run = await adapter.runs.put(makeRunDraft());
  const fight = await adapter.fights.put(makeFightDraft(run.id));
  return { adapter, run, fight };
}

describe("persistFinishRun", () => {
  it("saves a won run as finished with a finish time", async () => {
    const { adapter, run } = await seed();

    const saved = await persistFinishRun(adapter, { runId: run.id, outcome: "won" });

    expect(saved).toMatchObject({ status: "finished", outcome: "won", wipedAtFightId: null });
    expect(saved.finishedAt).not.toBeNull();
    expect(await adapter.runs.get(run.id)).toEqual(saved);
  });

  it("saves a lost run with the fight that ended it", async () => {
    const { adapter, run, fight } = await seed();

    const saved = await persistFinishRun(adapter, {
      runId: run.id,
      outcome: "lost",
      wipedAtFightId: fight.id,
    });

    expect(saved).toMatchObject({ outcome: "lost", wipedAtFightId: fight.id });
  });

  it("refuses a run that is already finished and leaves it unchanged", async () => {
    const { adapter, run } = await seed();
    const first = await persistFinishRun(adapter, { runId: run.id, outcome: "won" });

    await expect(persistFinishRun(adapter, { runId: run.id, outcome: "lost" })).rejects.toThrow(
      /not 'active'/,
    );
    expect(await adapter.runs.get(run.id)).toEqual(first);
  });

  it("refuses a fight from another run and leaves the run active", async () => {
    const { adapter, run } = await seed();
    const other = await adapter.runs.put(makeRunDraft({ name: "Other" }));
    const foreign = await adapter.fights.put(makeFightDraft(other.id));

    await expect(
      persistFinishRun(adapter, { runId: run.id, outcome: "lost", wipedAtFightId: foreign.id }),
    ).rejects.toThrow(/another run/);
    expect((await adapter.runs.get(run.id))?.status).toBe("active");
  });

  it("refuses a fight that does not exist", async () => {
    const { adapter, run } = await seed();

    await expect(
      persistFinishRun(adapter, { runId: run.id, outcome: "lost", wipedAtFightId: "missing" }),
    ).rejects.toThrow(/no longer exists/);
  });
});
