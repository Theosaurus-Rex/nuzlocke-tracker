/**
 * Dexie/IndexedDB storage adapter, the concrete implementation behind StorageAdapter.
 */

import Dexie from "dexie";
import type { Table, Transaction, IndexableType } from "dexie";

import type { Draft, Timestamped, Run, Route, Encounter, Mon, Death, Fight } from "@/domain/types";
import { MAX_MOVES, padMoveset } from "@/domain/moveset";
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

const DEFAULT_DATABASE_NAME = "nuzlocke-tracker";

const TABLE_NAMES = ["runs", "routes", "encounters", "mons", "deaths", "fights"] as const;
type TableName = (typeof TABLE_NAMES)[number];

/** Dexie schema. Plain `id` primary keys throughout. Never `++id`, since autoincrement keys are
 * forbidden here. */
class NuzlockeDexie extends Dexie {
  declare runs: Table<Run, string>;
  declare routes: Table<Route, string>;
  declare encounters: Table<Encounter, string>;
  declare mons: Table<Mon, string>;
  declare deaths: Table<Death, string>;
  declare fights: Table<Fight, string>;

  constructor(databaseName: string) {
    super(databaseName);
    this.version(1).stores({
      runs: "id, status",
      routes: "id, runId",
      encounters: "id, runId, routeId, monId",
      mons: "id, runId, status, encounterId",
      deaths: "id, runId, monId, cause.fightId",
      fights: "id, runId, status",
    });
    this.version(2)
      .stores({
        runs: "id, status",
        routes: "id, runId",
        encounters: "id, runId, routeId, monId",
        mons: "id, runId, status, encounterId",
        deaths: "id, runId, monId, cause.fightId",
        fights: "id, runId, status",
      })
      .upgrade((tx) =>
        tx
          .table<Mon, string>("mons")
          .toCollection()
          .modify((mon) => {
            if (mon.moves.length !== MAX_MOVES) {
              mon.moves = padMoveset(mon.moves);
            }
          }),
      );
    this.version(3)
      .stores({
        runs: "id, status",
        routes: "id, runId",
        encounters: "id, runId, routeId, monId",
        mons: "id, runId, status, encounterId",
        deaths: "id, runId, monId, cause.fightId",
        fights: "id, runId, status",
      })
      .upgrade((tx) =>
        tx
          .table<Run, string>("runs")
          .toCollection()
          .modify((run) => {
            run.outcome ??= null;
            run.wipedAtFightId ??= null;
          }),
      );
    this.version(4)
      .stores({
        runs: "id, status",
        routes: "id, runId",
        encounters: "id, runId, routeId, monId",
        mons: "id, runId, status, encounterId",
        deaths: "id, runId, monId, cause.fightId",
        fights: "id, runId, status",
      })
      .upgrade((tx) =>
        tx
          .table<Encounter, string>("encounters")
          .toCollection()
          .modify((encounter) => {
            encounter.missReason ??= null;
          }),
      );
    this.version(5)
      .stores({
        runs: "id, status",
        routes: "id, runId",
        encounters: "id, runId, routeId, monId",
        mons: "id, runId, status, encounterId",
        deaths: "id, runId, monId, cause.fightId",
        fights: "id, runId, status",
      })
      .upgrade((tx) =>
        Promise.all(
          TABLE_NAMES.map((name) =>
            tx
              .table<Timestamped, string>(name)
              .toCollection()
              .modify((row) => {
                row.ownerId ??= null;
                row.deletedAt ??= null;
              }),
          ),
        ),
      );
  }
}

/**
 * Either the database itself or a `Transaction` obtained from `db.transaction(...)`. Both expose
 * `.table(name)`, and calling it on the transaction is what makes a `Repository` built from it
 * join that transaction rather than starting an independent one.
 */
type TableSource = NuzlockeDexie | Transaction;

function isDexieDb(source: TableSource): source is NuzlockeDexie {
  return source instanceof Dexie;
}

function getTable<T, TKey>(source: TableSource, name: TableName): Table<T, TKey> {
  // Dexie#table and Transaction#table have incompatible overload sets, so TypeScript won't call
  // .table directly on the union. Branch on the concrete type instead.
  if (isDexieDb(source)) {
    return source.table(name);
  }
  return source.table(name) as Table<T, TKey>;
}

interface DexieTables {
  runs: Table<Run, string>;
  routes: Table<Route, string>;
  encounters: Table<Encounter, string>;
  mons: Table<Mon, string>;
  deaths: Table<Death, string>;
  fights: Table<Fight, string>;
}

function buildTables(source: TableSource): DexieTables {
  return {
    runs: getTable<Run, string>(source, "runs"),
    routes: getTable<Route, string>(source, "routes"),
    encounters: getTable<Encounter, string>(source, "encounters"),
    mons: getTable<Mon, string>(source, "mons"),
    deaths: getTable<Death, string>(source, "deaths"),
    fights: getTable<Fight, string>(source, "fights"),
  };
}

/**
 * One table's worth of CRUD, backed directly by a Dexie `Table`: either top-level, or bound to a
 * running transaction (see `DexieStorageAdapter.transaction`).
 */
class DexieRepository<T extends Timestamped, TIndexed extends keyof T> implements Repository<
  T,
  TIndexed
> {
  private readonly table: Table<T, string>;

  constructor(table: Table<T, string>) {
    this.table = table;
  }

  async get(id: string): Promise<T | undefined> {
    return live(await this.table.get(id));
  }

  getIncludingDeleted(id: string): Promise<T | undefined> {
    return this.table.get(id);
  }

  async getAll(): Promise<T[]> {
    return (await this.table.toArray()).filter(isLive);
  }

  async where<K extends TIndexed>(field: K, value: T[K]): Promise<T[]> {
    if (value === null || value === undefined) {
      throw unindexableValueError(field, value as null | undefined);
    }

    const rows = await this.table
      .where(String(field))
      .equals(value as unknown as IndexableType)
      .toArray();
    return rows.filter(isLive);
  }

  async put(record: Draft<T>): Promise<T> {
    const id = record.id ?? crypto.randomUUID();
    const existing = await this.table.get(id);
    const now = new Date().toISOString();
    const createdAt = existing ? existing.createdAt : (record.createdAt ?? now);

    const ownerId = record.ownerId ?? existing?.ownerId ?? null;
    const next = { ...record, id, createdAt, updatedAt: now, ownerId, deletedAt: null } as T;
    await this.table.put(next);
    return next;
  }

  async putMany(records: Draft<T>[]): Promise<T[]> {
    const results: T[] = [];
    for (const record of records) {
      results.push(await this.put(record));
    }
    return results;
  }

  async delete(id: string): Promise<void> {
    const existing = await this.table.get(id);
    if (!existing || existing.deletedAt !== null) {
      return;
    }
    const now = new Date().toISOString();
    await this.table.put({ ...existing, deletedAt: now, updatedAt: now });
  }

  async restoreMany(rows: T[]): Promise<T[]> {
    // Every row is validated before any of them are written, so a restore either lands whole
    // or fails whole, matching importBundle's transaction guarantee.
    for (const row of rows) {
      const error = restorableRowError(row);
      if (error) {
        throw error;
      }
    }
    const results: T[] = [];
    for (const row of rows) {
      const next = { ...row, ownerId: row.ownerId ?? null, deletedAt: row.deletedAt ?? null };
      await this.table.put(next);
      results.push(next);
    }
    return results;
  }
}

function isLive(row: Timestamped): boolean {
  return row.deletedAt === null || row.deletedAt === undefined;
}

function live<T extends Timestamped>(row: T | undefined): T | undefined {
  return row && isLive(row) ? row : undefined;
}

async function markAllDeleted<T extends Timestamped>(table: Table<T, string>): Promise<void> {
  const now = new Date().toISOString();
  await table.toCollection().modify((row) => {
    if (isLive(row)) {
      row.deletedAt = now;
      row.updatedAt = now;
    }
  });
}

class DexieStorageAdapter implements StorageAdapter {
  private readonly db: NuzlockeDexie;
  private readonly tables: DexieTables;

  readonly runs: Repository<Run, RunIndexedKey>;
  readonly routes: Repository<Route, RouteIndexedKey>;
  readonly encounters: Repository<Encounter, EncounterIndexedKey>;
  readonly mons: Repository<Mon, MonIndexedKey>;
  readonly deaths: Repository<Death, DeathIndexedKey>;
  readonly fights: Repository<Fight, FightIndexedKey>;

  constructor(db: NuzlockeDexie, source: TableSource = db) {
    this.db = db;
    this.tables = buildTables(source);
    this.runs = new DexieRepository(this.tables.runs);
    this.routes = new DexieRepository(this.tables.routes);
    this.encounters = new DexieRepository(this.tables.encounters);
    this.mons = new DexieRepository(this.tables.mons);
    this.deaths = new DexieRepository(this.tables.deaths);
    this.fights = new DexieRepository(this.tables.fights);
  }

  async init(): Promise<void> {
    if (!this.db.isOpen()) {
      await this.db.open();
    }
  }

  transaction<T>(fn: (tx: StorageAdapter) => Promise<T>): Promise<T> {
    const tableRefs = TABLE_NAMES.map((name) => this.db.table(name));
    // `fn` is invoked directly as the scope's return value, with no `await` between entering
    // the transaction and running it, which is what keeps this inside Dexie's transaction zone.
    return this.db.transaction("rw", tableRefs, (trans) =>
      fn(new DexieStorageAdapter(this.db, trans)),
    );
  }

  async exportAll(): Promise<ExportBundle> {
    const [runs, routes, encounters, mons, deaths, fights] = await Promise.all([
      this.runs.getAll(),
      this.routes.getAll(),
      this.encounters.getAll(),
      this.mons.getAll(),
      this.deaths.getAll(),
      this.fights.getAll(),
    ]);

    const own = <T extends Timestamped>(rows: T[]): T[] =>
      rows.filter((row) => row.ownerId === null);

    return {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      runs: own(runs),
      routes: own(routes),
      encounters: own(encounters),
      mons: own(mons),
      deaths: own(deaths),
      fights: own(fights),
    };
  }

  async clear(): Promise<void> {
    await Promise.all([
      markAllDeleted(this.tables.runs),
      markAllDeleted(this.tables.routes),
      markAllDeleted(this.tables.encounters),
      markAllDeleted(this.tables.mons),
      markAllDeleted(this.tables.deaths),
      markAllDeleted(this.tables.fights),
    ]);
  }

  async deathsByFight(fightId: string): Promise<Death[]> {
    // `cause.fightId` is a sparse index: only trainer deaths appear in it. The filter below
    // still checks cause.type, so this holds even if that sparse behaviour ever changed.
    const matches = await this.tables.deaths.where("cause.fightId").equals(fightId).toArray();
    return matches.filter(
      (death) => isLive(death) && death.cause.type === "trainer" && death.cause.fightId === fightId,
    );
  }
}

export function createDexieAdapter(databaseName: string = DEFAULT_DATABASE_NAME): StorageAdapter {
  const db = new NuzlockeDexie(databaseName);
  return new DexieStorageAdapter(db);
}
