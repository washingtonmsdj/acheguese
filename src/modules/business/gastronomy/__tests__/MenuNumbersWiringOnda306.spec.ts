import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

vi.mock("@/core/billing/BusinessSubscriptionService", () => ({
  BusinessSubscriptionService: {
    getByBusinessId: vi.fn(async () => ({ data: { plan_tier: "free" }, error: null })),
  },
}));

vi.mock("@/core/billing/services/CatalogService", () => ({
  CatalogService: { getPublishedPlanEntitlements: vi.fn(async () => null) },
}));

vi.mock("@/core/billing/entitlements", () => ({
  EntitlementsService: {
    getAll: vi.fn(() => ({
      canUseMenuCategories: true,
      canUseMenuImages: true,
      canUseMenuVariations: true,
      canUseMenuAddons: true,
      canManageAvailability: true,
      maxMenuItems: null,
      maxImages: null,
    })),
  },
}));

vi.mock("@/core/media", () => ({
  isMediaAssetReference: vi.fn(() => false),
  resolveMediaAssetSource: vi.fn((value: unknown) =>
    typeof value === "string" ? value : null,
  ),
}));

import { MenuService } from "@/core/business/services/MenuService";

/**
 * Onda 306A — fiação dos validadores SSOT de menuItemNumbers nas
 * quatro escritas do MenuService, como primeiro passo (antes do
 * contexto de plano e de qualquer ida ao banco). Complementa as
 * ondas 25/26 nos caminhos de serviço ainda sem cobertura direta.
 */

const MENU_ID = "22222222-2222-4222-8222-222222222222";
const ITEM_ID = "33333333-3333-4333-8333-333333333333";

describe("MenuService — validadores SSOT como primeiro passo (onda 306A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("createItem com tempo de preparo zero nao toca o banco", async () => {
    const result = await MenuService.createItem({
      menu_id: MENU_ID,
      name: "Pizza",
      price: 30,
      preparation_time_min: 0,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/tempo de preparo/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("updateItem com preco null nao toca o banco", async () => {
    const result = await MenuService.updateItem(ITEM_ID, {
      price: null as unknown as number,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/preço do item/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("updateItem com limite de alerta negativo nao toca o banco", async () => {
    const result = await MenuService.updateItem(ITEM_ID, {
      stock_alert_threshold: -1,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/limite de alerta de estoque/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("createVariation com ajuste infinito nao toca o banco", async () => {
    const result = await MenuService.createVariation({
      item_id: ITEM_ID,
      name: "Grande",
      price_adjustment: Number.POSITIVE_INFINITY,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/ajuste de preço/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("createAddon com quantidade maxima fracionaria nao toca o banco", async () => {
    const result = await MenuService.createAddon({
      item_id: ITEM_ID,
      name: "Bacon extra",
      price: 4.5,
      max_quantity: 1.5,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/quantidade máxima/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
