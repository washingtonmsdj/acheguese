import { describe, expect, it, vi } from "vitest";
import { loadEngineMenu, paymentsFromProfileMetadata, type EngineCatalog } from "@/app/pages/nordeste/engineMenu";

const CATALOG: EngineCatalog = {
  business: {
    gastronomy_profile: {
      delivery_enabled: true,
      takeout_enabled: true,
      delivery_fee: 5,
      minimum_order: 20,
      delivery_time_min: 30,
      delivery_time_max: 45,
      metadata: { accepted_payment_methods: ["pix", "cash", "card_on_delivery", "pix", "boleto"] },
    },
  } as EngineCatalog["business"],
  menu: {
    id: "menu-1",
    business_id: "biz-1",
    name: "Cardápio",
    is_active: true,
    display_order: 0,
    created_at: "2026-12-12T00:00:00.000Z",
    updated_at: "2026-12-12T00:00:00.000Z",
    categories: [
      {
        id: "pratos",
        menu_id: "menu-1",
        name: "Pratos",
        display_order: 0,
        is_available: true,
        created_at: "2026-12-12T00:00:00.000Z",
        updated_at: "2026-12-12T00:00:00.000Z",
        items: [
          {
            id: "item-1",
            category_id: "pratos",
            name: "Prato do motor",
            base_price: 22.5,
            is_vegetarian: false,
            is_vegan: false,
            is_gluten_free: false,
            is_lactose_free: false,
            is_spicy: false,
            is_available: true,
            is_featured: false,
            display_order: 0,
            metadata: null,
            created_at: "2026-12-12T00:00:00.000Z",
            updated_at: "2026-12-12T00:00:00.000Z",
            variants: [],
            addons: [],
          },
        ],
      },
    ],
  },
};

describe("loadEngineMenu", () => {
  it("módulo pausado não busca nada", async () => {
    const loadCatalog = vi.fn(async () => CATALOG);
    await expect(loadEngineMenu(1, { enabled: () => false, links: { 1: "biz-1" }, loadCatalog })).resolves.toBeNull();
    expect(loadCatalog).not.toHaveBeenCalled();
  });

  it("sem vínculo verificado não busca nada", async () => {
    const loadCatalog = vi.fn(async () => CATALOG);
    await expect(loadEngineMenu(99, { enabled: () => true, links: {}, loadCatalog })).resolves.toBeNull();
    expect(loadCatalog).not.toHaveBeenCalled();
  });

  it("vinculado e ativo converte o catálogo do motor para a vitrine", async () => {
    const menu = await loadEngineMenu(1, {
      enabled: () => true,
      links: { 1: "biz-1" },
      loadCatalog: async () => CATALOG,
    });
    expect(menu?.sections[0].items[0]).toMatchObject({ id: "item-1", name: "Prato do motor", priceCents: 2250 });
    expect(menu?.delivery).toEqual({ feeCents: 500, minOrderCents: 2000, estimate: "30–45 min" });
    expect(menu?.payments).toEqual(["Pix", "Dinheiro", "Cartão na entrega"]);
  });

  it("catálogo sem itens publicados ou falha de leitura devolve null", async () => {
    const empty: EngineCatalog = { business: CATALOG.business, menu: { ...CATALOG.menu!, categories: [] } };
    await expect(
      loadEngineMenu(1, { enabled: () => true, links: { 1: "biz-1" }, loadCatalog: async () => empty }),
    ).resolves.toBeNull();
    await expect(
      loadEngineMenu(1, {
        enabled: () => true,
        links: { 1: "biz-1" },
        loadCatalog: async () => {
          throw new Error("rede");
        },
      }),
    ).resolves.toBeNull();
  });
});

describe("paymentsFromProfileMetadata", () => {
  it("sem dado válido não inventa pagamento", () => {
    expect(paymentsFromProfileMetadata(null)).toEqual([]);
    expect(paymentsFromProfileMetadata({})).toEqual([]);
    expect(paymentsFromProfileMetadata({ accepted_payment_methods: "pix" })).toEqual([]);
    expect(paymentsFromProfileMetadata({ accepted_payment_methods: [42, "boleto"] })).toEqual([]);
  });
});
