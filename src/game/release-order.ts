import { toNameForm } from "@/game/pokeapi/resolve";
import { GAMES } from "@/game/registry";
import type { GameData } from "@/game/types";

/** Ties keep their input order, so paired versions stay in registry order. */
export function sortByRelease(games: readonly GameData[]): GameData[] {
  return games.toSorted((a, b) => a.released.localeCompare(b.released));
}

export function gamesInReleaseOrder(): GameData[] {
  return sortByRelease(Object.values(GAMES));
}

/** Short names that start with the query come first, then short names containing it, then full titles. */
export function searchGames(query: string): GameData[] {
  const q = toNameForm(query);
  const ordered = gamesInReleaseOrder();
  const nameOf = (game: GameData): string => toNameForm(game.name);
  const titleOf = (game: GameData): string => toNameForm(game.title);
  const prefixed = ordered.filter((game) => nameOf(game).startsWith(q));
  const named = ordered.filter((game) => !prefixed.includes(game) && nameOf(game).includes(q));
  const titled = ordered.filter(
    (game) => !prefixed.includes(game) && !named.includes(game) && titleOf(game).includes(q),
  );
  return [...prefixed, ...named, ...titled];
}

export function findGameByName(text: string): GameData | undefined {
  const q = toNameForm(text);
  return Object.values(GAMES).find(
    (game) => toNameForm(game.name) === q || toNameForm(game.title) === q,
  );
}
