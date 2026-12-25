import { describe, expect, it, vi } from "vitest";
import {
  hoursFromEngineCatalog,
  loadEngineHours,
  loadEngineMenu,
  paymentsFromProfileMetadata,
  type EngineCatalog,
} from "@/app/pages/nordeste/engineMenu";

const CATALOG: EngineCatalog = {
  business: {
    id: "biz-1",
    business_data_id: "biz-1",
    profile_id: "profile-1",
    name: "Restaurante do motor",
    description: "Catalogo do motor de gastronomia",
    category: "restaurante",
    location_id: "location-1",
    tem_delivery: true,
    aceita_cartao: true,
    aceita_pix: true,
    status: "active",
    rating: 0,
    total_reviews: 0,
    total_products: 1,
    is_premium: false,
    is_verified: true,
    can_post_vagas: false,
    formas_pagamento: ["pix", "dinheiro", "cartao"],
    especialidades: [],
    facilidades: [],
    modos_atendimento: ["delivery", "takeout"],
    created_at: "2026-12-12T00:00:00.000Z",
    updated_at: "2026-12-12T00:00:00.000Z",
    gastronomy_profile: {
      id: "gastronomy-profile-1",
      business_id: "biz-1",
      cuisine_type: "baiana",
      cuisine_subtypes: ["moqueca"],
      price_range: "$$",
      delivery_enabled: true,
      takeout_enabled: true,
      dine_in_enabled: true,
      delivery_fee: 5,
      minimum_order: 20,
      delivery_time_min: 30,
      delivery_time_max: 45,
      accepts_reservations: true,
      has_parking: false,
      has_wifi: true,
      seating_capacity: 40,
      has_accessibility: false,
      has_kids_area: false,
      has_live_music: false,
      status: "active",
      metadata: { accepted_payment_methods: ["pix", "cash", "card_on_delivery", "pix", "boleto"] },
      created_at: "2026-12-12T00:00:00.000Z",
      updated_at: "2026-12-12T00:00:00.000Z",
    },
  },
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
    // Atributos coletados no Gestor chegam à vitrine pela mesma porta única.
    expect(menu?.attributes).toEqual({
      cuisine_type: "baiana",
      cuisine_subtypes: ["moqueca"],
      price_range: "$$",
      dine_in_enabled: true,
      accepts_reservations: true,
      has_parking: false,
      has_wifi: true,
      has_accessibility: false,
      has_kids_area: false,
      has_live_music: false,
      seating_capacity: 40,
    });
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

describe("loadEngineHours (produtor runtime via ENGINE_MENU_LINKS, onda 19)", () => {
  const withHours = (horario: unknown, menu: EngineCatalog["menu"] = CATALOG.menu): EngineCatalog => ({
    business: { ...CATALOG.business!, horario_funcionamento: horario as never },
    menu,
  });
  const deps = (catalog: EngineCatalog) => ({
    enabled: () => true,
    links: { 1: "biz-1" },
    loadCatalog: async () => catalog,
  });

  it("projeta o canônico PT: overnight intacto, dia closed omitido", async () => {
    const catalog = withHours({
      sexta: { open: "18:00", close: "02:00", closed: false },
      domingo: { open: "00:00", close: "00:00", closed: true },
    });
    // sexta = 5; domingo fechado some (shape da vitrine não tem flag).
    await expect(loadEngineHours(1, deps(catalog))).resolves.toEqual({ 5: [["18:00", "02:00"]] });
  });

  it("horário não exige cardápio publicado", async () => {
    const catalog = withHours({ segunda: { open: "09:00", close: "18:00" } }, null);
    await expect(loadEngineHours(1, deps(catalog))).resolves.toEqual({ 1: [["09:00", "18:00"]] });
    await expect(loadEngineMenu(1, deps(catalog))).resolves.toBeNull();
  });

  it("shape fora do canônico falha fechado: sem-horario, nunca aberto", () => {
    for (const horario of [
      { "terça": { open: "09:00", close: "18:00" } },
      { segunda: { open: "9:00", close: "18:00" } },
      { segunda: { open: "09:00", close: "18:00", closed: "false" } },
      { segunda: { open: "09:00", close: "09:00" } },
      null,
      undefined,
    ]) {
      expect(hoursFromEngineCatalog(withHours(horario))).toBeUndefined();
    }
    expect(hoursFromEngineCatalog(null)).toBeUndefined();
  });

  it("módulo pausado ou sem vínculo não busca nada", async () => {
    const loadCatalog = vi.fn(async () => withHours({ segunda: { open: "09:00", close: "18:00" } }));
    await expect(
      loadEngineHours(1, { enabled: () => false, links: { 1: "biz-1" }, loadCatalog }),
    ).resolves.toBeUndefined();
    await expect(
      loadEngineHours(99, { enabled: () => true, links: {}, loadCatalog }),
    ).resolves.toBeUndefined();
    expect(loadCatalog).not.toHaveBeenCalled();
  });

  it("identidade divergente do vínculo descarta catálogo inteiro (slug antes de id)", async () => {
    const other: EngineCatalog = {
      business: {
        ...CATALOG.business!,
        business_data_id: "biz-outra",
        horario_funcionamento: { segunda: { open: "09:00", close: "18:00" } },
      },
      menu: CATALOG.menu,
    };
    await expect(loadEngineHours(1, deps(other))).resolves.toBeUndefined();
    await expect(loadEngineMenu(1, deps(other))).resolves.toBeNull();
  });

  it("falha de leitura devolve sem-horario", async () => {
    await expect(
      loadEngineHours(1, {
        enabled: () => true,
        links: { 1: "biz-1" },
        loadCatalog: async () => {
          throw new Error("rede");
        },
      }),
    ).resolves.toBeUndefined();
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
