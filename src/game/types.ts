/**
 * Static game-data types: the shape of one game's route order and boss rosters.
 * Hand-authorable TypeScript, not JSON, so a missing level fails `pnpm build`. Species are plain
 * strings, so `scripts/check-game-data.ts` is what catches a typo'd one.
 */

import type { FightKind, GameId, LevelCapMilestone } from "@/domain/types";

/** One member of a boss's team. Levels are hand-entered. */
export interface BossMon {
  species: string;
  level: number;
}

export type Region = string;

export interface FightDef {
  /** Stable, game-scoped id, e.g. "gym-falkner". */
  id: string;
  name: string;
  kind: FightKind;
  /** Traversal order among this game's fights. Unique, not necessarily contiguous with routes. */
  order: number;
  grantsBadge: boolean;
  region: Region;
  /** The badge name for a fight that grants one. */
  badge: string | null;
  /** Number of the badge image in PokéAPI's sprite set. */
  badgeSprite: number | null;
  roster: BossMon[];
}

export interface RouteDef {
  /** Stable, game-scoped id, e.g. "route-29". */
  id: string;
  name: string;
  /** Traversal order among this game's routes. Unique and contiguous. */
  order: number;
  region: Region;
  /** Every Pokemon on this route is a gift, egg, fossil, trade or static. No wild encounters. */
  only?: "gift" | "static";
}

export interface MonFields {
  nature: boolean;
  ability: boolean;
  heldItem: boolean;
  gender: boolean;
  shiny: boolean;
}

export interface GameData {
  id: GameId;
  name: string;
  /** The full title as on the box, such as "Pokémon Red Version". */
  title: string;
  /** The generation whose types and move stats this game's runs resolve against. */
  generation: number;
  /** First release anywhere, as an ISO date. Hand-entered. */
  released: string;
  /** The heading for elite_four and champion fights. "Elite Four" when unset. */
  league?: string;
  /** Turns a field on or off where the game differs from its generation's default. */
  fields?: Partial<MonFields>;
  routes: RouteDef[];
  fights: FightDef[];
  /** Level caps by progress, in order. Written by hand, no roster needed. */
  levelCaps: LevelCapMilestone[];
}

export const TYPES = [
  "normal",
  "fire",
  "water",
  "electric",
  "grass",
  "ice",
  "fighting",
  "poison",
  "ground",
  "flying",
  "psychic",
  "bug",
  "rock",
  "ghost",
  "dragon",
  "dark",
  "steel",
  "fairy",
  "unknown",
] as const;

export type Type = (typeof TYPES)[number];

export function isType(name: string): name is Type {
  return (TYPES as readonly string[]).includes(name);
}
