import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AIIntent } from "../domain/types";
import { SearchBusinessesActionHandler } from "../actions/SearchBusinessesActionHandler";

const mocks = vi.hoisted(() => ({
  getBusinessesList: vi.fn(),
  getBusinessesByIds: vi.fn(),
  listTemporarilyClosedBusinessIds: vi.fn(),
}));

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getBusinessesList: mocks.getBusinessesList,
    getBusinessesByIds: mocks.getBusinessesByIds,
  },
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: { getCanonicalUrl: vi.fn(() => undefined) },
}));

vi.mock("@/core/business/BusinessHoursService", () => ({
  BusinessHoursService: {
    listTemporarilyClosedBusinessIds: mocks.listTemporarilyClosedBusinessIds,
  },
}));

vi.mock("@/core/geospatial", () => ({
  spatialSearchService: { searchHybrid: vi.fn() },
}));

const openAllDay = Object.fromEntries(
  ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"].map(
    (day) => [day, { open: "00:00", close: "23:59" }],
  ),
);

function business(id: string) {
  return {
    id,
    profile_id: `profile-${id}`,
    name: `Pizzaria ${id}`,
    category: "restaurante",
    description: "",
    slug: `pizzaria-${id}`,
    geographic_path: null,
    is_premium: false,
    is_verified: false,
    tem_delivery: false,
    logo_url: null,
    rating: 4.5,
    horario_funcionamento: openAllDay,
  };
}

const openNowIntent: AIIntent = {
  type: "business_search",
  query: "pizzaria aberta agora",
  normalizedQuery: "pizzaria",
  confidence: 0.9,
  filters: { tags: ["aberto_agora"] },
  source: "fallback",
};

// Onda 291B (Busca) — filtro honesto "aberto agora": se a leitura de
// fechamento temporario falha, devolver a lista sem filtrar afirmava
// "aberta agora" de empresa possivelmente fechada. Erro != filtro aplicado.
describe("SearchBusinessesActionHandler aberto_agora (onda 291B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [business("1"), business("2")],
    });
  });

  it("fail-closed quando o fechamento temporario nao pode ser verificado", async () => {
    mocks.listTemporarilyClosedBusinessIds.mockResolvedValue({
      data: null,
      error: "db down",
    });

    const handler = new SearchBusinessesActionHandler();
    const { items } = await handler.execute(openNowIntent, {});
    // Nunca afirma "aberto agora" sem verificação: vazio sinalizado.
    expect(items).toEqual([]);
  });

  it("exclui temporariamente fechada e mantem aberta verificada", async () => {
    mocks.listTemporarilyClosedBusinessIds.mockResolvedValue({
      data: ["2"],
      error: null,
    });

    const handler = new SearchBusinessesActionHandler();
    const { items } = await handler.execute(openNowIntent, {});

    expect(items.map((item) => item.id)).toEqual(["profile-1"]);
  });
});
