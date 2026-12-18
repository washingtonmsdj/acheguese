import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  menusResult: vi.fn(),
  getGastronomyBusiness: vi.fn(),
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => {
            const chain: Record<string, unknown> = {};
            chain.order = () => chain;
            chain.range = () => mocks.menusResult();
            return chain;
          },
        }),
      }),
    }),
  },
}));
vi.mock("@/core/business/services/OpeningHoursService", () => ({
  OpeningHoursService: {},
}));
vi.mock("../gastronomy.queries", () => ({
  getGastronomyBusiness: mocks.getGastronomyBusiness,
  getGastronomyBusinesses: vi.fn(),
}));
vi.mock("../resolveGastronomyBusinessId", () => ({
  resolveGastronomyBusinessId: vi.fn(async (id: string) => id),
}));
vi.mock("../couponDiscount", () => ({
  isMenuPromotionDiscountValid: vi.fn(() => true),
}));
vi.mock("../menuPromotionApplicable", () => ({
  mapMenuPromotionRow: vi.fn(() => null),
}));
vi.mock("@/core/media", () => ({
  resolveMediaAssetSource: vi.fn(() => null),
}));
vi.mock("../../dataProvenance", () => ({
  menuItemProvenanceVerdict: vi.fn(() => "verified"),
}));

import {
  getFeaturedMenuItems,
  getMenusByBusiness,
  getMenuUsageStats,
  getPublicFoodItems,
  getPublicMenuCatalog,
} from "../menu.queries";

const businessId = "00000000-0000-4000-8000-0000000000aa";
const readError = { code: "57014", message: "statement timeout" };

describe("getMenusByBusiness erro != vazio (onda 285A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getGastronomyBusiness.mockResolvedValue({ id: businessId });
  });

  it("erro de leitura lanca em vez de virar cardapio vazio", async () => {
    mocks.menusResult.mockResolvedValue({ data: null, error: readError });
    await expect(getMenusByBusiness(businessId)).rejects.toThrow(
      /Nao foi possivel carregar os cardapios: statement timeout/,
    );
  });

  it("sem menu ativo confirmado resolve [] (vazio de verdade)", async () => {
    mocks.menusResult.mockResolvedValue({ data: [], error: null });
    await expect(getMenusByBusiness(businessId)).resolves.toEqual([]);
  });

  it("menus existentes resolvem normalmente", async () => {
    mocks.menusResult.mockResolvedValue({
      data: [{ id: "menu-1", business_id: businessId }],
      error: null,
    });
    await expect(getMenusByBusiness(businessId)).resolves.toHaveLength(1);
  });

  it("consumidores internos propagam a falha (sem []/null/zero falso)", async () => {
    mocks.menusResult.mockResolvedValue({ data: null, error: readError });
    await expect(getFeaturedMenuItems(businessId)).rejects.toThrow(/cardapios/);
    await expect(getPublicMenuCatalog(businessId)).rejects.toThrow(/cardapios/);
    await expect(getPublicFoodItems({ businessId })).rejects.toThrow(/cardapios/);
    await expect(getMenuUsageStats(businessId)).rejects.toThrow(/cardapios/);
  });
});
