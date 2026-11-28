import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import {
  defaultPokeApiRoutes,
  STUB_NETWORK_ERROR,
  stubPokeApi,
  stubStatus,
} from "@/test/pokeapi-fetch";
import { evolutionSpeciesIndexRefs, speciesIndexFixture } from "@/test/pokeapi-fixtures";

import { PokeApiError } from "./client";
import type { RawIndex } from "./map";
import {
  configurePokeApiQueries,
  shouldRetry,
  useMove,
  useMoveIndex,
  useEvolutionLine,
  useNextEvolutions,
  useSpecies,
  useSpeciesIndex,
  useSpeciesMany,
} from "./queries";

const extendedSpeciesIndex: RawIndex = {
  results: [...speciesIndexFixture.results, ...evolutionSpeciesIndexRefs],
};

function stubWithEvolutions(overrides: Record<string, unknown> = {}) {
  return stubPokeApi({
    ...defaultPokeApiRoutes,
    "/pokemon?limit=100000": extendedSpeciesIndex,
    ...overrides,
  });
}

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

function testClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

describe("shouldRetry", () => {
  it("never retries a 404", () => {
    expect(shouldRetry(0, new PokeApiError(404, "/pokemon/x"))).toBe(false);
  });

  it("retries other failures twice", () => {
    const error = new PokeApiError("network", "/pokemon/x");
    expect(shouldRetry(0, error)).toBe(true);
    expect(shouldRetry(1, error)).toBe(true);
    expect(shouldRetry(2, error)).toBe(false);
  });
});

describe("configurePokeApiQueries", () => {
  it("caches PokéAPI queries forever and uses shouldRetry", () => {
    const client = new QueryClient();
    configurePokeApiQueries(client);
    expect(client.getQueryDefaults(["pokeapi", "species", "pidgey"])).toMatchObject({
      staleTime: Infinity,
      gcTime: Infinity,
      retry: shouldRetry,
    });
  });

  it("leaves other queries alone", () => {
    const client = new QueryClient();
    configurePokeApiQueries(client);
    expect(client.getQueryDefaults(["runs"]).staleTime).toBeUndefined();
  });
});

describe("hooks", () => {
  it("loads the species index without alternate forms", async () => {
    stubPokeApi(defaultPokeApiRoutes);
    const { result } = renderHook(() => useSpeciesIndex(), { wrapper: wrapper(testClient()) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.some((e) => e.name === "venusaur-mega")).toBe(false);
  });

  it("loads the move index sorted by id", async () => {
    stubPokeApi(defaultPokeApiRoutes);
    const { result } = renderHook(() => useMoveIndex(), { wrapper: wrapper(testClient()) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((e) => e.id)).toEqual([22, 33, 204, 450]);
    expect(result.current.data?.some((e) => e.name === "vine-whip")).toBe(true);
  });

  it("loads one species by name", async () => {
    stubPokeApi(defaultPokeApiRoutes);
    const { result } = renderHook(() => useSpecies("clefairy"), { wrapper: wrapper(testClient()) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.pastTypes).toEqual([{ throughGeneration: 5, types: ["normal"] }]);
  });

  it("loads many species into a map, fetching each name once and skipping failures", async () => {
    const fetchMock = stubPokeApi(defaultPokeApiRoutes);
    const { result } = renderHook(
      () => useSpeciesMany(["clefairy", "pidgey", "clefairy", "missingno"]),
      { wrapper: wrapper(testClient()) },
    );
    await waitFor(() => expect(result.current.size).toBe(2));
    expect([...result.current.keys()].sort()).toEqual(["clefairy", "pidgey"]);
    const clefairyCalls = fetchMock.mock.calls.filter(
      ([url]) => typeof url === "string" && url.endsWith("/pokemon/clefairy"),
    );
    expect(clefairyCalls).toHaveLength(1);
  });

  it("shares its cache with useSpecies", async () => {
    const fetchMock = stubPokeApi(defaultPokeApiRoutes);
    const client = testClient();
    configurePokeApiQueries(client);
    const single = renderHook(() => useSpecies("clefairy"), { wrapper: wrapper(client) });
    await waitFor(() => expect(single.result.current.isSuccess).toBe(true));
    fetchMock.mockClear();

    const many = renderHook(() => useSpeciesMany(["clefairy"]), { wrapper: wrapper(client) });

    await waitFor(() => expect(many.result.current.has("clefairy")).toBe(true));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches nothing for an empty name", () => {
    const fetchMock = stubPokeApi(defaultPokeApiRoutes);
    renderHook(() => useSpecies(null), { wrapper: wrapper(testClient()) });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("loads one move by name", async () => {
    stubPokeApi(defaultPokeApiRoutes);
    const { result } = renderHook(() => useMove("vine-whip"), { wrapper: wrapper(testClient()) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.power).toBe(45);
  });

  it("surfaces a 404 as an error", async () => {
    stubPokeApi({});
    const { result } = renderHook(() => useSpecies("missingno"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect((result.current.error as PokeApiError).status).toBe(404);
  });

  it("errors instead of hanging pending when the browser is offline", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onlineManager.setOnline(false);
    try {
      stubPokeApi({ "/pokemon?limit=100000": STUB_NETWORK_ERROR });
      const client = new QueryClient();
      configurePokeApiQueries(client);
      const { result } = renderHook(() => useSpeciesIndex(), { wrapper: wrapper(client) });

      await act(() => vi.advanceTimersByTimeAsync(4000));

      expect(result.current.isError).toBe(true);
      expect((result.current.error as PokeApiError).status).toBe("network");
    } finally {
      onlineManager.setOnline(true);
      vi.useRealTimers();
    }
  });

  it("returns the next stages by name", async () => {
    stubWithEvolutions();
    const { result } = renderHook(() => useNextEvolutions("gloom"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.data).toEqual([
      { id: 45, name: "vileplume" },
      { id: 182, name: "bellossom" },
    ]);
  });

  it("drops a next stage missing from the species index", async () => {
    stubWithEvolutions();
    const { result } = renderHook(() => useNextEvolutions("eevee"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.data).toEqual([
      { id: 134, name: "vaporeon" },
      { id: 135, name: "jolteon" },
      { id: 136, name: "flareon" },
    ]);
  });

  it("is empty for a final stage", async () => {
    stubWithEvolutions();
    const { result } = renderHook(() => useNextEvolutions("victreebel"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.data).toEqual([]);
  });

  it("is empty, not pending, for a name the index does not know", async () => {
    stubWithEvolutions();
    const { result } = renderHook(() => useNextEvolutions("missingno"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual([]);
    expect(result.current.isPending).toBe(false);
  });

  it("fetches nothing without a species", () => {
    const fetchMock = stubWithEvolutions();
    renderHook(() => useNextEvolutions(null), { wrapper: wrapper(testClient()) });
    const urls = fetchMock.mock.calls.map(([input]) =>
      input instanceof Request ? input.url : String(input),
    );
    expect(urls.some((url) => url.includes("/pokemon-species"))).toBe(false);
  });

  it("evolves a regional form into its own region's next stage", async () => {
    stubWithEvolutions();
    const { result } = renderHook(() => useNextEvolutions("Alolan Sandshrew"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.data).toEqual([{ id: 10102, name: "sandslash-alola" }]);
  });

  it("offers a base species' next stage with its regional forms", async () => {
    stubWithEvolutions();
    const { result } = renderHook(() => useNextEvolutions("sandshrew"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.data).toEqual([
      { id: 28, name: "sandslash" },
      { id: 10102, name: "sandslash-alola" },
    ]);
  });

  it("reports failure", async () => {
    stubWithEvolutions({ "/pokemon-species/44": stubStatus(500) });
    const { result } = renderHook(() => useNextEvolutions("gloom"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

const pikachuRoutes = {
  "/pokemon?limit=100000": {
    results: [
      ...extendedSpeciesIndex.results,
      { name: "pikachu", url: "https://pokeapi.co/api/v2/pokemon/25/" },
      { name: "raichu", url: "https://pokeapi.co/api/v2/pokemon/26/" },
      { name: "pichu", url: "https://pokeapi.co/api/v2/pokemon/172/" },
      { name: "pikachu-rock-star", url: "https://pokeapi.co/api/v2/pokemon/10080/" },
    ],
  },
  "/pokemon-species/172": {
    id: 172,
    name: "pichu",
    evolution_chain: { url: "https://pokeapi.co/api/v2/evolution-chain/10/" },
  },
  "/pokemon-species/25": {
    id: 25,
    name: "pikachu",
    evolution_chain: { url: "https://pokeapi.co/api/v2/evolution-chain/10/" },
  },
  "/evolution-chain/10": {
    id: 10,
    chain: {
      species: { name: "pichu", url: "https://pokeapi.co/api/v2/pokemon-species/172/" },
      evolves_to: [
        {
          species: { name: "pikachu", url: "https://pokeapi.co/api/v2/pokemon-species/25/" },
          evolution_details: [{ gender: null }],
          evolves_to: [
            {
              species: { name: "raichu", url: "https://pokeapi.co/api/v2/pokemon-species/26/" },
              evolution_details: [{ gender: null }],
              evolves_to: [],
            },
          ],
        },
      ],
    },
  },
};

describe("Pikachu dress-up forms", () => {
  it("share Pikachu's line, so a costume and a plain Pikachu are dupes", async () => {
    stubWithEvolutions(pikachuRoutes);
    const { result } = renderHook(() => useEvolutionLine("Pikachu (Rock Star)"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current).toBeDefined());
    expect(result.current).toEqual(
      expect.arrayContaining(["pikachu", "raichu", "pichu", "pikachu-rock-star"]),
    );
  });

  it("put the costume in the line of a plain Pikachu", async () => {
    stubWithEvolutions(pikachuRoutes);
    const { result } = renderHook(() => useEvolutionLine("pichu"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current).toBeDefined());
    expect(result.current).toContain("pikachu-rock-star");
  });

  it("do not evolve", async () => {
    stubWithEvolutions(pikachuRoutes);
    const { result } = renderHook(() => useNextEvolutions("Pikachu (Rock Star)"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual([]);
  });

  it("are not offered when Pichu evolves", async () => {
    stubWithEvolutions(pikachuRoutes);
    const { result } = renderHook(() => useNextEvolutions("pichu"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.data).toEqual([{ id: 25, name: "pikachu" }]);
  });
});

describe("useEvolutionLine", () => {
  it("includes the base line and regional forms for a regional form", async () => {
    stubWithEvolutions();
    const { result } = renderHook(() => useEvolutionLine("sandshrew-alola"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current).toBeDefined());
    expect(result.current).toEqual([
      "sandshrew",
      "sandslash",
      "sandshrew-alola",
      "sandslash-alola",
    ]);
  });

  it("includes regional forms for a base species", async () => {
    stubWithEvolutions();
    const { result } = renderHook(() => useEvolutionLine("sandslash"), {
      wrapper: wrapper(testClient()),
    });
    await waitFor(() => expect(result.current).toBeDefined());
    expect(result.current).toContain("sandshrew-alola");
  });

  it("is undefined without a species", () => {
    stubWithEvolutions();
    const { result } = renderHook(() => useEvolutionLine(null), {
      wrapper: wrapper(testClient()),
    });
    expect(result.current).toBeUndefined();
  });
});
