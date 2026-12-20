/**
 * In-memory reference implementation of StorageAdapter, backed by Maps rather than IndexedDB.
 */

import type { Draft, Timestamped, Run, Route, Encounter, Mon, Death, Fight } from "@/domain/types";
import { SCHEMA_VERSION } from "@/domain/schema";
import type { ExportBundle } from "@/domain/schema";

import type {
  StorageAdapter,
  Repository,
  Row,
  SyncLog,
  TableName,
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

interface SyncState {
  log: Map<string, { table: TableName; id: string }>;
  cursor: string | null;
}

function logKey(table: TableName, id: string): string {
  return `${table}:${id}`;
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

function markAllDeleted<T extends Timestamped>(
  table: Map<string, T>,
  name: TableName,
  state: SyncState,
): void {
  const now = new Date().toISOString();
  for (const [id, row] of table) {
    if (isLive(row)) {
      table.set(id, { ...row, deletedAt: now, updatedAt: now });
      state.log.set(logKey(name, id), { table: name, id });
    }
  }
}

function ownLive<T extends Timestamped>(table: Map<string, T>): T[] {
  return Array.from(table.values()).filter((row) => isLive(row) && row.ownerId === null);
}

function createRepository<T extends Timestamped, TIndexed extends keyof T>(
  table: Map<string, T>,
  name: TableName,
  state: SyncState,
): Repository<T, TIndexed> {
  function logRow(id: string): void {
    state.log.set(logKey(name, id), { table: name, id });
  }

  function put(record: Draft<T>): Promise<T> {
    const id = record.id ?? crypto.randomUUID();
    const existing = table.get(id);
    const now = new Date().toISOString();
    const createdAt = existing ? existing.createdAt : (record.createdAt ?? now);

    const ownerId = record.ownerId ?? existing?.ownerId ?? null;
    const next = { ...record, id, createdAt, updatedAt: now, ownerId, deletedAt: null } as T;
    table.set(id, next);
    logRow(id);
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
        logRow(id);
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
        logRow(next.id);
        results.push(next);
      }
      return Promise.resolve(results);
    },
  };
}

function createSyncLog(tables: Tables, state: SyncState): SyncLog {
  const tableMap = (name: TableName): Map<string, Row> => tables[name];

  return {
    pending() {
      const rows: { table: TableName; row: Row }[] = [];
      for (const { table, id } of state.log.values()) {
        const row = tableMap(table).get(id);
        if (row) {
          rows.push({ table, row });
        }
      }
      return Promise.resolve(rows);
    },
    confirmPush(sent) {
      for (const { table, id, updatedAt } of sent) {
        const row = tableMap(table).get(id);
        if (row?.updatedAt !== updatedAt) {
          continue;
        }
        state.log.delete(logKey(table, id));
        if (row.deletedAt) {
          tableMap(table).delete(id);
        }
      }
      return Promise.resolve();
    },
    applyPull(table, rows) {
      let written = 0;
      for (const row of rows) {
        const local = tableMap(table).get(row.id);
        if (!local || row.updatedAt > local.updatedAt) {
          tableMap(table).set(row.id, {
            ...row,
            ownerId: row.ownerId ?? null,
            deletedAt: row.deletedAt ?? null,
          });
          written += 1;
        }
      }
      return Promise.resolve(written);
    },
    getCursor() {
      return Promise.resolve(state.cursor);
    },
    setCursor(cursor) {
      state.cursor = cursor;
      return Promise.resolve();
    },
  };
}

class MemoryStorageAdapter implements StorageAdapter {
  private readonly tables: Tables;
  private readonly state: SyncState = { log: new Map(), cursor: null };

  readonly runs: Repository<Run, RunIndexedKey>;
  readonly routes: Repository<Route, RouteIndexedKey>;
  readonly encounters: Repository<Encounter, EncounterIndexedKey>;
  readonly mons: Repository<Mon, MonIndexedKey>;
  readonly deaths: Repository<Death, DeathIndexedKey>;
  readonly fights: Repository<Fight, FightIndexedKey>;
  readonly sync: SyncLog;

  constructor() {
    this.tables = createTables();
    this.runs = createRepository<Run, RunIndexedKey>(this.tables.runs, "runs", this.state);
    this.routes = createRepository<Route, RouteIndexedKey>(
      this.tables.routes,
      "routes",
      this.state,
    );
    this.encounters = createRepository<Encounter, EncounterIndexedKey>(
      this.tables.encounters,
      "encounters",
      this.state,
    );
    this.mons = createRepository<Mon, MonIndexedKey>(this.tables.mons, "mons", this.state);
    this.deaths = createRepository<Death, DeathIndexedKey>(
      this.tables.deaths,
      "deaths",
      this.state,
    );
    this.fights = createRepository<Fight, FightIndexedKey>(
      this.tables.fights,
      "fights",
      this.state,
    );
    this.sync = createSyncLog(this.tables, this.state);
  }

  init(): Promise<void> {
    return Promise.resolve();
  }

  async transaction<T>(fn: (tx: StorageAdapter) => Promise<T>): Promise<T> {
    const snapshot = cloneTables(this.tables);
    const logSnapshot = new Map(this.state.log);
    const cursorSnapshot = this.state.cursor;
    try {
      return await fn(this);
    } catch (error) {
      restoreTable(this.tables.runs, snapshot.runs);
      restoreTable(this.tables.routes, snapshot.routes);
      restoreTable(this.tables.encounters, snapshot.encounters);
      restoreTable(this.tables.mons, snapshot.mons);
      restoreTable(this.tables.deaths, snapshot.deaths);
      restoreTable(this.tables.fights, snapshot.fights);
      restoreTable(this.state.log, logSnapshot);
      this.state.cursor = cursorSnapshot;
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
    markAllDeleted(this.tables.runs, "runs", this.state);
    markAllDeleted(this.tables.routes, "routes", this.state);
    markAllDeleted(this.tables.encounters, "encounters", this.state);
    markAllDeleted(this.tables.mons, "mons", this.state);
    markAllDeleted(this.tables.deaths, "deaths", this.state);
    markAllDeleted(this.tables.fights, "fights", this.state);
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
