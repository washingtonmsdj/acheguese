import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 30 (Comunidade C) — erro ao resolver locations do feed != feed vazio.
// expandFeedLocationIds capturava o erro da query de locations, logava e
// retornava []: getFeed devolvia { posts: [] } e o feed de grupo exibia
// "nenhuma publicação" durante queda/RLS/timeout (isError nunca ligava,
// embora CommunityFeed/CommunityOverviewSurface já tratem isError).
// Erro na expansão de distritos era pior: feed parcial silencioso
// (erro != subconjunto). Correção: propagar como PostError, igual à
// query principal de posts; vazio genuíno continua { posts: [] }.

const state = vi.hoisted(() => ({
  locationsError: null as { message: string; code: string } | null,
  districtsError: null as { message: string; code: string } | null,
  locationsData: [] as Array<{
    id: string;
    type: string;
    parent_id: string | null;
    status?: string;
  }>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      let inColumn = "";
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "or", "lt", "order", "limit", "range"]) {
        chain[m] = () => chain;
      }
      chain.in = (column: string) => {
        inColumn = column;
        return chain;
      };
      chain.then = (
        resolve: (v: { data: unknown; error: unknown }) => void,
      ) => {
        if (table === "locations" && inColumn === "id") {
          resolve({
            data: state.locationsError ? null : state.locationsData,
            error: state.locationsError,
          });
        } else if (table === "locations") {
          resolve({
            data: state.districtsError ? null : [],
            error: state.districtsError,
          });
        } else {
          resolve({ data: [], error: null });
        }
      };
      return chain;
    },
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getActiveProfile: async () => null },
}));

vi.mock(
  "@/core/location/repositories/createLocationRepository",
  () => ({
    createLocationRepository: () => ({
      findByIds: async () => {
        if (state.locationsError) throw state.locationsError;
        return state.locationsData;
      },
      findActiveChildren: async () => {
        if (state.districtsError) throw state.districtsError;
        return [];
      },
    }),
  }),
);

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: vi.fn(),
}));

import { getFeed } from "./posts.feed.queries";

beforeEach(() => {
  state.locationsError = null;
  state.districtsError = null;
  state.locationsData = [];
});

describe("getFeed — erro de locations propaga (erro != vazio)", () => {
  it("feed de grupo rejeita quando a query de locations falha", async () => {
    state.locationsError = { message: "permission denied", code: "42501" };
    await expect(
      getFeed({ location_ids: ["loc-1", "loc-2"] }),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("rejeita quando a expansão de distritos falha (não entrega subconjunto)", async () => {
    state.locationsData = [{ id: "city-1", type: "city", parent_id: null, status: "active" }];
    state.districtsError = { message: "statement timeout", code: "57014" };
    await expect(
      getFeed({ location_ids: ["city-1"] }),
    ).rejects.toMatchObject({ code: "57014" });
  });

  it("city_filter rejeita quando a query de distritos falha", async () => {
    state.districtsError = { message: "permission denied", code: "42501" };
    await expect(
      getFeed({ location_id: "city-1", city_filter: true }),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("sucesso vazio continua feed vazio (controle)", async () => {
    state.locationsData = [
      { id: "dist-1", type: "district", parent_id: "city-1", status: "active" },
    ];
    await expect(getFeed({ location_ids: ["dist-1"] })).resolves.toEqual({
      posts: [],
      hasMore: false,
    });
    state.locationsData = [];
    await expect(getFeed({ location_ids: ["gone"] })).resolves.toEqual({
      posts: [],
      hasMore: false,
    });
  });
});
