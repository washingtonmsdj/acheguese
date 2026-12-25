import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 296B (Busca) — bucket professionals era o único ligado sem pool
// ampliado: cortava em 20 (PAGINATION.DEFAULT_LIMIT da query) ANTES do
// filtro por vínculo da comunidade, então profissional vinculado além
// dos 20 primeiros por rating sumia como "nenhum resultado". Os irmãos
// (businesses/classifieds/events/posts) já pedem domainLimit (100 com
// communityId) antes de filtrar; professionals não tinha nem o parâmetro.

const mocks = vi.hoisted(() => ({
  searchProfessionals: vi.fn(),
  getCanonicalUrlFromTarget: vi.fn(),
}));

vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: {
    searchProfessionals: mocks.searchProfessionals,
  },
}));

vi.mock("@/core/professional/services/ProfessionalUrlService", () => ({
  ProfessionalUrlService: {
    getCanonicalUrlFromTarget: mocks.getCanonicalUrlFromTarget,
  },
}));

import {
  createProviderInput,
  getSearchProviders,
} from "@/core/search/providers/searchProviders";

function makeProfessional(index: number) {
  return {
    professional_data_id: `prof-${index}`,
    name: `Profissional ${index}`,
    category: "Eletricista",
    description: null,
    logo_url: null,
    neighborhood: null,
    city: null,
    rating: 5 - index / 100,
    total_reviews: 0,
    created_at: "2026-01-01T00:00:00Z",
  };
}

const ALL = Array.from({ length: 60 }, (_, index) => makeProfessional(index));

describe("professionalsProvider — pool da comunidade (onda 296B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Simula o servidor: honra filters.limit, padrão 20.
    mocks.searchProfessionals.mockImplementation(
      async (_query: string, filters: { limit?: number }) =>
        ALL.slice(0, filters.limit ?? 20),
    );
    mocks.getCanonicalUrlFromTarget.mockImplementation(
      (professional: { professional_data_id: string }) =>
        `/profissionais/${professional.professional_data_id}`,
    );
  });

  it("com communityId pede pool de 100 e acha vinculado além dos 20", async () => {
    const [provider] = getSearchProviders(["professionals"]);
    const result = await provider.search(
      createProviderInput(
        "eletricista",
        { communityId: "comunidade-1" },
        { professional: new Set(["prof-45"]) },
      ),
    );

    expect(mocks.searchProfessionals).toHaveBeenCalledWith(
      "eletricista",
      expect.objectContaining({ limit: 100 }),
    );
    expect(result.payload.professionals?.map((p) => p.professional_data_id)).toEqual([
      "prof-45",
    ]);
  });

  it("sem communityId mantém limite de exibição 20", async () => {
    const [provider] = getSearchProviders(["professionals"]);
    const result = await provider.search(
      createProviderInput("eletricista", {}, {}),
    );

    expect(mocks.searchProfessionals).toHaveBeenCalledWith(
      "eletricista",
      expect.objectContaining({ limit: 20 }),
    );
    expect(result.payload.professionals).toHaveLength(20);
  });
});
