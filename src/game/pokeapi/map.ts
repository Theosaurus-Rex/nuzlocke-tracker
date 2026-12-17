import type { Gender } from "@/domain/types";
import { isType, type Type } from "@/game/types";

import { FIRST_ALTERNATE_FORM_ID, isPickableForm } from "./forms";
import { GENERATION_NUMBER, VERSION_GROUP_GENERATION } from "./generations";
import type { IndexEntry, Move, PastMoveValue, PastTypes, Species } from "./model";

const ITEM_SPRITE_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items";
const BADGE_SPRITE_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/badges";

const TYPE_ICON_BASE =
  "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/types/generation-viii/sword-shield/small";

const TYPE_ICON_ID: Record<Exclude<Type, "unknown">, number> = {
  normal: 1,
  fighting: 2,
  flying: 3,
  poison: 4,
  ground: 5,
  rock: 6,
  bug: 7,
  ghost: 8,
  steel: 9,
  fire: 10,
  water: 11,
  grass: 12,
  electric: 13,
  psychic: 14,
  ice: 15,
  dragon: 16,
  dark: 17,
  fairy: 18,
};

export function typeIconUrl(type: Exclude<Type, "unknown">): string {
  return `${TYPE_ICON_BASE}/${TYPE_ICON_ID[type]}.png`;
}

export function badgeSpriteUrl(sprite: number): string {
  return `${BADGE_SPRITE_BASE}/${sprite}.png`;
}

export function itemSpriteUrl(name: string): string {
  return `${ITEM_SPRITE_BASE}/${name}.png`;
}

interface NamedRef {
  name: string;
  url: string;
}

interface RawTypeSlot {
  slot: number;
  type: NamedRef;
}

export interface RawIndex {
  results: NamedRef[];
}

interface RawSpritePair {
  front_default?: string | null;
  front_shiny?: string | null;
  front_female?: string | null;
  front_shiny_female?: string | null;
}

export interface RawPokemon {
  id: number;
  name: string;
  types: RawTypeSlot[];
  past_types: { generation: NamedRef; types: RawTypeSlot[] }[];
  sprites?: RawSpritePair & {
    versions?: {
      "generation-vii"?: { icons?: RawSpritePair };
      "generation-viii"?: { icons?: RawSpritePair };
    };
  };
}

export interface RawMove {
  id: number;
  name: string;
  type: NamedRef;
  power: number | null;
  accuracy: number | null;
  pp: number | null;
  past_values: {
    power: number | null;
    accuracy: number | null;
    pp: number | null;
    type: NamedRef | null;
    version_group: NamedRef;
  }[];
}

export function idFromUrl(url: string): number {
  const match = /\/(\d+)\/?$/.exec(url);
  if (match?.[1] === undefined) throw new Error(`no id in PokéAPI url ${url}`);
  return Number(match[1]);
}

function toType(ref: NamedRef): Type {
  return isType(ref.name) ? ref.name : "unknown";
}

function slotTypes(slots: RawTypeSlot[]): Type[] {
  return [...slots].sort((a, b) => a.slot - b.slot).map((s) => toType(s.type));
}

function toIndex(raw: RawIndex): IndexEntry[] {
  return raw.results
    .map((r) => ({ id: idFromUrl(r.url), name: r.name }))
    .sort((a, b) => a.id - b.id);
}

export function toSpeciesIndex(raw: RawIndex): IndexEntry[] {
  return toIndex(raw).filter(
    (entry) => entry.id < FIRST_ALTERNATE_FORM_ID || isPickableForm(entry.name),
  );
}

export function toMoveIndex(raw: RawIndex): IndexEntry[] {
  return toIndex(raw);
}

export function toAbilityIndex(raw: RawIndex): IndexEntry[] {
  return toIndex(raw);
}

export function toItemIndex(raw: RawIndex): IndexEntry[] {
  return toIndex(raw);
}

export function toSpecies(raw: RawPokemon): Species {
  const pastTypes: PastTypes[] = raw.past_types
    .flatMap((entry) => {
      const generation = GENERATION_NUMBER[entry.generation.name];
      return generation === undefined
        ? []
        : [{ throughGeneration: generation, types: slotTypes(entry.types) }];
    })
    .sort((a, b) => a.throughGeneration - b.throughGeneration);

  return {
    id: raw.id,
    name: raw.name,
    types: slotTypes(raw.types),
    pastTypes,
    sprites: {
      still: raw.sprites?.front_default ?? null,
      stillShiny: raw.sprites?.front_shiny ?? null,
      stillFemale: raw.sprites?.front_female ?? null,
      stillShinyFemale: raw.sprites?.front_shiny_female ?? null,
      icon:
        raw.sprites?.versions?.["generation-vii"]?.icons?.front_default ??
        raw.sprites?.versions?.["generation-viii"]?.icons?.front_default ??
        null,
      iconFemale:
        raw.sprites?.versions?.["generation-vii"]?.icons?.front_female ??
        raw.sprites?.versions?.["generation-viii"]?.icons?.front_female ??
        null,
    },
  };
}

export interface RawPokemonSpecies {
  id: number;
  name: string;
  evolution_chain: { url: string } | null;
}

export interface RawEvolutionDetail {
  gender: number | null;
}

export interface RawChainLink {
  species: NamedRef;
  evolution_details?: RawEvolutionDetail[];
  evolves_to: RawChainLink[];
}

export interface RawEvolutionChain {
  id: number;
  chain: RawChainLink;
}

function findLink(link: RawChainLink, speciesId: number): RawChainLink | undefined {
  if (idFromUrl(link.species.url) === speciesId) return link;
  for (const child of link.evolves_to) {
    const found = findLink(child, speciesId);
    if (found !== undefined) return found;
  }
  return undefined;
}

const POKEAPI_GENDER: Record<"female" | "male", number> = { female: 1, male: 2 };

function isOpenTo(child: RawChainLink, gender: Gender | null): boolean {
  if (gender !== "female" && gender !== "male") return true;
  const methods = child.evolution_details ?? [];
  if (methods.length === 0) return true;
  return methods.some(
    (method) => method.gender === null || method.gender === POKEAPI_GENDER[gender],
  );
}

export function nextStages(
  chain: RawEvolutionChain,
  speciesId: number,
  gender: Gender | null = null,
): number[] {
  const link = findLink(chain.chain, speciesId);
  if (link === undefined) return [];
  return link.evolves_to
    .filter((child) => isOpenTo(child, gender))
    .map((child) => idFromUrl(child.species.url));
}

export function evolutionLine(chain: RawEvolutionChain): number[] {
  const ids: number[] = [];
  const walk = (link: RawChainLink): void => {
    ids.push(idFromUrl(link.species.url));
    link.evolves_to.forEach(walk);
  };
  walk(chain.chain);
  return ids;
}

export function toMove(raw: RawMove): Move {
  const pastValues: PastMoveValue[] = raw.past_values
    .flatMap((entry) => {
      const generation = VERSION_GROUP_GENERATION[entry.version_group.name];
      if (generation === undefined) return [];
      return [
        {
          throughGeneration: generation - 1,
          power: entry.power,
          accuracy: entry.accuracy,
          pp: entry.pp,
          type: entry.type === null ? null : toType(entry.type),
        },
      ];
    })
    .sort((a, b) => a.throughGeneration - b.throughGeneration);

  return {
    id: raw.id,
    name: raw.name,
    type: toType(raw.type),
    power: raw.power,
    accuracy: raw.accuracy,
    pp: raw.pp,
    pastValues,
  };
}
