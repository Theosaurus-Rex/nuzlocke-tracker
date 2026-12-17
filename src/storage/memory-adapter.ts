/**
 * In-memory reference implementation of StorageAdapter, backed by Maps rather than IndexedDB.
 */

import type { Draft, Timestamped, Run, Route, Encounter, Mon, Death, Fight } from "@/domain/types";
import { SCHEMA_VERSION } from "@/domain/schema";
import type { ExportBundle } from "@/domain/schema";

import type {
  StorageAdapter,
  Repository,
  RunIndexedKey,
  RouteIndexedKey,
  EncounterIndexedKey,
  MonIndexedKey,
  DeathIndexedKey,
  FightIndexedKey,
} from "./adapter";
import { restorableRowError, unindexableValueError } from "./repository-guards";

interface Tables {
  runs: Map<string, Run>;
  routes: Map<string, Route>;
  encounters: Map<string, Encounter>;
  mons: Map<string, Mon>;
  deaths: Map<string, Death>;
  fights: Map<string, Fight>;
}

function createTables(): Tables {
  return {
    runs: new Map(),
    routes: new Map(),
    encounters: new Map(),
    mons: new Map(),
    deaths: new Map(),
    fights: new Map(),
  };
}

/** Shallow snapshot: safe because `put` always replaces, never mutates, a row in place. */
function cloneTables(tables: Tables): Tables {
  return {
    runs: new Map(tables.runs),
    routes: new Map(tables.routes),
    encounters: new Map(tables.encounters),
    mons: new Map(tables.mons),
    deaths: new Map(tables.deaths),
    fights: new Map(tables.fights),
  };
}

function restoreTable<T>(live: Map<string, T>, snapshot: Map<string, T>): void {
  live.clear();
  for (const [id, value] of snapshot) {
    live.set(id, value);
  }
}

function isLive(row: Timestamped): boolean {
  return row.deletedAt === null || row.deletedAt === undefined;
}

function live<T extends Timestamped>(row: T | undefined): T | undefined {
  return row && isLive(row) ? row : undefined;
}

function markAllDeleted<T extends Timestamped>(table: Map<string, T>): void {
  const now = new Date().toISOString();
  for (const [id, row] of table) {
    if (isLive(row)) {
      table.set(id, { ...row, deletedAt: now, updatedAt: now });
    }
  }
}

function ownLive<T extends Timestamped>(table: Map<string, T>): T[] {
  return Array.from(table.values()).filter((row) => isLive(row) && row.ownerId === null);
}

function createRepository<T extends Timestamped, TIndexed extends keyof T>(
  table: Map<string, T>,
): Repository<T, TIndexed> {
  function put(record: Draft<T>): Promise<T> {
    const id = record.id ?? crypto.randomUUID();
    const existing = table.get(id);
    const now = new Date().toISOString();
    const createdAt = existing ? existing.createdAt : (record.createdAt ?? now);

    const ownerId = record.ownerId ?? existing?.ownerId ?? null;
    const next = { ...record, id, createdAt, updatedAt: now, ownerId, deletedAt: null } as T;
    table.set(id, next);
    return Promise.resolve(next);
  }

  return {
    get(id) {
      return Promise.resolve(live(table.get(id)));
    },
    getIncludingDeleted(id) {
      return Promise.resolve(table.get(id));
    },
    getAll() {
      return Promise.resolve(Array.from(table.values()).filter(isLive));
    },
    where(field, value) {
      if (value === null || value === undefined) {
        return Promise.reject(unindexableValueError(field, value as null | undefined));
      }
      return Promise.resolve(
        Array.from(table.values()).filter((row) => isLive(row) && row[field] === value),
      );
    },
    put,
    async putMany(records) {
      const results: T[] = [];
      for (const record of records) {
        results.push(await put(record));
      }
      return results;
    },
    delete(id) {
      const existing = table.get(id);
      if (existing && isLive(existing)) {
        const now = new Date().toISOString();
        table.set(id, { ...existing, deletedAt: now, updatedAt: now });
      }
      return Promise.resolve();
    },
    restoreMany(rows) {
      // Every row is validated before any is written, so a restore lands whole or fails whole,
      // matching importBundle's transaction guarantee. Rejects rather than throwing
      // synchronously, so callers can await or .catch() like any other Repository method.
      for (const row of rows) {
        const error = restorableRowError(row);
        if (error) {
          return Promise.reject(error);
        }
      }
      const results: T[] = [];
      for (const row of rows) {
        const next = { ...row, ownerId: row.ownerId ?? null, deletedAt: row.deletedAt ?? null };
        table.set(next.id, next);
        results.push(next);
      }
      return Promise.resolve(results);
    },
  };
}

class MemoryStorageAdapter implements StorageAdapter {
  private readonly tables: Tables;

  readonly runs: Repository<Run, RunIndexedKey>;
  readonly routes: Repository<Route, RouteIndexedKey>;
  readonly encounters: Repository<Encounter, EncounterIndexedKey>;
  readonly mons: Repository<Mon, MonIndexedKey>;
  readonly deaths: Repository<Death, DeathIndexedKey>;
  readonly fights: Repository<Fight, FightIndexedKey>;

  constructor() {
    this.tables = createTables();
    this.runs = createRepository<Run, RunIndexedKey>(this.tables.runs);
    this.routes = createRepository<Route, RouteIndexedKey>(this.tables.routes);
    this.encounters = createRepository<Encounter, EncounterIndexedKey>(this.tables.encounters);
    this.mons = createRepository<Mon, MonIndexedKey>(this.tables.mons);
    this.deaths = createRepository<Death, DeathIndexedKey>(this.tables.deaths);
    this.fights = createRepository<Fight, FightIndexedKey>(this.tables.fights);
  }

  init(): Promise<void> {
    return Promise.resolve();
  }

  async transaction<T>(fn: (tx: StorageAdapter) => Promise<T>): Promise<T> {
    const snapshot = cloneTables(this.tables);
    try {
      return await fn(this);
    } catch (error) {
      restoreTable(this.tables.runs, snapshot.runs);
      restoreTable(this.tables.routes, snapshot.routes);
      restoreTable(this.tables.encounters, snapshot.encounters);
      restoreTable(this.tables.mons, snapshot.mons);
      restoreTable(this.tables.deaths, snapshot.deaths);
      restoreTable(this.tables.fights, snapshot.fights);
      throw error;
    }
  }

  exportAll(): Promise<ExportBundle> {
    return Promise.resolve({
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      runs: ownLive(this.tables.runs),
      routes: ownLive(this.tables.routes),
      encounters: ownLive(this.tables.encounters),
      mons: ownLive(this.tables.mons),
      deaths: ownLive(this.tables.deaths),
      fights: ownLive(this.tables.fights),
    });
  }

  clear(): Promise<void> {
    markAllDeleted(this.tables.runs);
    markAllDeleted(this.tables.routes);
    markAllDeleted(this.tables.encounters);
    markAllDeleted(this.tables.mons);
    markAllDeleted(this.tables.deaths);
    markAllDeleted(this.tables.fights);
    return Promise.resolve();
  }

  deathsByFight(fightId: string): Promise<Death[]> {
    return Promise.resolve(
      Array.from(this.tables.deaths.values()).filter(
        (death) =>
          isLive(death) && death.cause.type === "trainer" && death.cause.fightId === fightId,
      ),
    );
  }
}

export function createMemoryAdapter(): StorageAdapter {
  return new MemoryStorageAdapter();
}
