import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  eq: vi.fn(),
  in: vi.fn(),
  payloads: [] as Array<{ data: unknown; error: null }>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

import { mapGastronomyLayerRuntimeService } from "../MapGastronomyLayerRuntimeService";
import { mapLayerRuntimeService } from "../MapLayerRuntimeService";

/**
 * Onda 27 (Empresas B): os dois leitores de pin de gastronomia do mapa
 * eram os únicos públicos fora do SSOT de visibilidade — status literal
 * e nenhum filtro de `business_role`, então `brand_hub` ativo (projetado
 * em `public_business_search`, que só filtra status) virava pin sem URL
 * pública. A regra vive em `businessVisibility.ts`: pin/card só
 * standalone/branch.
 */
function chain() {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "gte", "lte", "order", "limit"]) {
    query[method] = vi.fn(() => query);
  }
  query.eq = mocks.eq.mockImplementation(() => query);
  query.in = mocks.in.mockImplementation(() => query);
  query.then = (
    resolve: (value: { data: unknown; error: null }) => void,
  ) => resolve(mocks.payloads.shift() ?? { data: [], error: null });
  return query;
}

const BOUNDS: [number, number, number, number] = [-38.6, -13, -38.4, -12.8];

describe("pin de gastronomia: visibilidade SSOT (onda 27)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.payloads.length = 0;
    mocks.from.mockImplementation(() => chain());
  });

  it("view pública filtra status e papel pelo SSOT", async () => {
    mocks.payloads.push(
      {
        data: [
          {
            id: "biz-1",
            profile_id: "prof-1",
            business_name: "Pizzaria",
            slug: "pizzaria",
            latitude: -12.9,
            longitude: -38.5,
            rating: 4.5,
            is_premium: false,
            is_verified: true,
            category: "pizza",
            location_id: "loc-1",
            status: "active",
          },
        ],
        error: null,
      },
      {
        data: [
          {
            business_id: "biz-1",
            cuisine_type: "pizza",
            delivery_enabled: true,
            status: "active",
          },
        ],
        error: null,
      },
    );

    const result =
      await mapGastronomyLayerRuntimeService.getGastronomyByBounds(BOUNDS);

    expect(result).toHaveLength(1);
    expect(mocks.from).toHaveBeenCalledWith("public_business_search");
    expect(mocks.eq).toHaveBeenCalledWith("status", "active");
    expect(mocks.in).toHaveBeenCalledWith("business_role", [
      "standalone",
      "branch",
    ]);
  });

  it("business_data (camada legada) filtra status e papel pelo SSOT", async () => {
    mocks.payloads.push({
      data: [
        {
          id: "biz-1",
          profile_id: "prof-1",
          business_name: "Pizzaria",
          slug: "pizzaria",
          rating: 4.5,
          is_premium: false,
          is_verified: true,
          category: "pizza",
          location_id: "loc-1",
          address: { latitude: -12.9, longitude: -38.5 },
          gastronomy_profiles: {
            cuisine_type: "pizza",
            delivery_enabled: true,
          },
        },
      ],
      error: null,
    });

    const result = await mapLayerRuntimeService.getGastronomyByBounds(BOUNDS);

    expect(result).toHaveLength(1);
    expect(mocks.from).toHaveBeenCalledWith("business_data");
    expect(mocks.eq).toHaveBeenCalledWith("status", "active");
    expect(mocks.in).toHaveBeenCalledWith("business_role", [
      "standalone",
      "branch",
    ]);
  });
});
