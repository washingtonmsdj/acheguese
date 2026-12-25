import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  limit: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

import { MenuPromotionService } from "../MenuPromotionService";
import { MENU_PROMOTION_MAX_LIST } from "../../types/gastronomyMenu";

const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";
const ITEM_ID = "22222222-2222-4222-8222-222222222222";

function promotionRow(index: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `33333333-3333-4333-8333-${String(index).padStart(12, "0")}`,
    business_id: BUSINESS_ID,
    title: `Promo ${index}`,
    description: null,
    discount_type: "percentage",
    discount_value: 10,
    rules: {},
    applicable_scope: "selected",
    valid_from: "2026-12-01T00:00:00.000Z",
    valid_until: "2026-12-31T00:00:00.000Z",
    is_active: true,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    menu_promotion_items: [{ menu_item_id: ITEM_ID }],
    ...overrides,
  };
}

function mockListResult(result: { data: unknown; error: unknown }) {
  const builder: Record<string, unknown> = {};
  builder.select = vi.fn(() => builder);
  builder.eq = vi.fn(() => builder);
  builder.order = vi.fn(() => builder);
  mocks.limit.mockResolvedValue(result);
  builder.limit = mocks.limit;
  mocks.from.mockReturnValue(builder);
}

describe("MenuPromotionService.listByBusiness (onda 296)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lista integra devolve promocoes com itens da juncao", async () => {
    mockListResult({ data: [promotionRow(1)], error: null });

    const result = await MenuPromotionService.listByBusiness(BUSINESS_ID);

    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0].applicable_items).toEqual([ITEM_ID]);
  });

  it("promocao divergente nao some da lista do gestor em silencio", async () => {
    mockListResult({
      data: [
        promotionRow(1),
        // scope 'all' com juncao nao-vazia = divergencia (fail-closed).
        promotionRow(2, { applicable_scope: "all" }),
      ],
      error: null,
    });

    const result = await MenuPromotionService.listByBusiness(BUSINESS_ID);

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/divergentes/i);
  });

  it("acima do teto da lista nao trunca em silencio", async () => {
    mockListResult({
      data: Array.from({ length: MENU_PROMOTION_MAX_LIST + 1 }, (_, i) =>
        promotionRow(i + 1),
      ),
      error: null,
    });

    const result = await MenuPromotionService.listByBusiness(BUSINESS_ID);

    // Sentinela MAX+1: sem ela o corte no teto e indistinguivel de
    // lista completa com exatamente MAX promocoes.
    expect(mocks.limit).toHaveBeenCalledWith(MENU_PROMOTION_MAX_LIST + 1);
    expect(result.data).toBeNull();
    expect(result.error).toMatch(/limite/i);
  });

  it("data nula sem erro nao vira lista vazia", async () => {
    mockListResult({ data: null, error: null });

    const result = await MenuPromotionService.listByBusiness(BUSINESS_ID);

    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
  });

  it("erro de leitura propaga como erro, nao como vazio", async () => {
    mockListResult({ data: null, error: { message: "falha de rede" } });

    const result = await MenuPromotionService.listByBusiness(BUSINESS_ID);

    expect(result.data).toBeNull();
    expect(result.error).toBe("falha de rede");
  });
});
