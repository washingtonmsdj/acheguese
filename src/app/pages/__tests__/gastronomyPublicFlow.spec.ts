import { describe, expect, it, vi } from "vitest";

import { areaPath } from "@/app/pages/nordeste/areas";
import { loadEngineMenu, type EngineCatalog } from "@/app/pages/nordeste/engineMenu";
import {
  filterFood,
  findPlaceBySlug,
  FOOD_PLACES,
  getMenu,
  placePath,
} from "@/app/pages/nordeste/foodCatalog";
import { MENUS } from "@/app/pages/nordeste/foodMenus";
import { lineKey, resolveLine, validatePicks } from "@/app/pages/nordeste/useCart";
import {
  isPublicRuntimeRoute,
  requiresPreContextAuthentication,
} from "@/core/routing/config/authRequiredRuntimeRoutes";

/**
 * T2 (#50) — fluxo público de Gastronomia ponta a ponta, offline.
 *
 * Implementação canônica (ver docs/07-modules/gastronomy-public-flow-certification.md):
 * a vitrine do portal (NordesteGastronomia/NordesteRestaurant) é a superfície
 * pública; o motor (core/business + modules/business/gastronomy) só entra como
 * fonte de cardápio via engineMenu/gastronomyBridge quando houver vínculo
 * verificado. Este spec amarra lista → detalhe → cardápio → carrinho com
 * fixture do motor, sem rede e sem mock que esconda contrato: a conversão e o
 * carrinho são os reais.
 */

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
    formas_pagamento: ["pix", "dinheiro"],
    especialidades: [],
    facilidades: [],
    modos_atendimento: ["delivery", "takeout"],
    created_at: "2026-12-12T00:00:00.000Z",
    updated_at: "2026-12-12T00:00:00.000Z",
    gastronomy_profile: {
      id: "gastronomy-profile-1",
      business_id: "biz-1",
      cuisine_type: "brasileira",
      cuisine_subtypes: [],
      price_range: "$$",
      delivery_enabled: true,
      takeout_enabled: true,
      dine_in_enabled: false,
      delivery_fee: 5,
      minimum_order: 20,
      delivery_time_min: 30,
      delivery_time_max: 45,
      accepts_reservations: false,
      has_parking: false,
      has_wifi: false,
      has_accessibility: false,
      has_kids_area: false,
      has_live_music: false,
      status: "active",
      metadata: { accepted_payment_methods: ["pix", "cash"] },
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
            variants: [
              {
                id: "var-grande",
                item_id: "item-1",
                name: "Grande",
                price_adjustment: 7.5,
                is_default: false,
                display_order: 0,
                is_available: true,
                created_at: "2026-12-12T00:00:00.000Z",
                updated_at: "2026-12-12T00:00:00.000Z",
              },
            ],
            addons: [
              {
                id: "add-queijo",
                item_id: "item-1",
                name: "Queijo extra",
                price: 3,
                max_quantity: 1,
                display_order: 0,
                is_available: true,
                created_at: "2026-12-12T00:00:00.000Z",
                updated_at: "2026-12-12T00:00:00.000Z",
              },
            ],
          },
          {
            id: "item-off",
            category_id: "pratos",
            name: "Indisponível",
            base_price: 10,
            is_vegetarian: false,
            is_vegan: false,
            is_gluten_free: false,
            is_lactose_free: false,
            is_spicy: false,
            is_available: false,
            is_featured: false,
            display_order: 1,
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

const noFilters = {
  q: "",
  kind: "",
  hood: "",
  onlyWhats: false,
  onlyInsta: false,
  onlyOpen: false,
  sort: "az" as const,
  origin: null,
};

describe("T2 gastronomia: lista → detalhe (vitrine do portal)", () => {
  it("lista pública tem lugares e o detalhe resolve pelo slug da lista", () => {
    const listed = filterFood(FOOD_PLACES, noFilters);
    expect(listed.length).toBeGreaterThan(0);
    const place = listed[0];
    expect(placePath(place)).toBe(`/gastronomia/${place.slug}`);
    expect(findPlaceBySlug(place.slug)?.id).toBe(place.id);
    expect(areaPath("gastronomia")).toBe("/gastronomia");
  });

  it("empty: busca sem resultado devolve lista vazia, slug inexistente devolve null", () => {
    expect(filterFood(FOOD_PLACES, { ...noFilters, q: "zzz-inexistente-zzz" })).toEqual([]);
    expect(findPlaceBySlug("zzz-inexistente-zzz")).toBeNull();
  });

  it("sem cardápio publicado o detalhe cai para contato: MENUS vazio em produção", () => {
    // Verdade atual: nenhum cardápio do portal publicado; em DEV só existe
    // o demo (id -1, nunca listado), em produção MENUS é {}.
    expect(Object.keys(MENUS).filter((id) => id !== "-1")).toEqual([]);
    for (const place of FOOD_PLACES) expect(getMenu(place)).toBeNull();
  });
});

describe("T2 gastronomia: cardápio do motor → carrinho (fixture)", () => {
  it("fluxo completo: vínculo verificado converte, item indisponível some, carrinho resolve com picks", async () => {
    const place = FOOD_PLACES[0];
    const menu = await loadEngineMenu(place.id, {
      enabled: () => true,
      links: { [place.id]: "biz-1" },
      loadCatalog: async () => CATALOG,
    });
    expect(menu).not.toBeNull();
    const items = menu!.sections.flatMap((s) => s.items);
    expect(items.map((i) => i.id)).toEqual(["item-1"]);
    expect(menu!.delivery?.feeCents).toBe(500);
    expect(menu!.payments).toEqual(["Pix", "Dinheiro"]);

    const item = items[0];
    // Grupo obrigatório de variante: sem escolha não valida nem resolve.
    expect(Object.keys(validatePicks(item, {}))).not.toEqual([]);
    const picks = { opcao: ["var-grande"], adicionais: ["add-queijo"] };
    expect(validatePicks(item, picks)).toEqual({});

    const line = resolveLine(menu!, {
      key: lineKey(item.id, picks, ""),
      itemId: item.id,
      picks,
      qty: 2,
      note: "",
    });
    expect(line).not.toBeNull();
    // 22,50 base + 7,50 variante + 3,00 adicional = 33,00; x2 = 66,00.
    expect(line!.unitCents).toBe(3300);
    expect(line!.totalCents).toBe(6600);
  });

  it("error: falha de leitura do motor devolve null e a página segue com contato", async () => {
    const place = FOOD_PLACES[0];
    const menu = await loadEngineMenu(place.id, {
      enabled: () => true,
      links: { [place.id]: "biz-1" },
      loadCatalog: async () => {
        throw new Error("data plane degradado");
      },
    });
    expect(menu).toBeNull();
  });

  it("sem vínculo verificado nada é buscado (não mostra cardápio de outra empresa)", async () => {
    const loadCatalog = vi.fn(async () => CATALOG);
    const menu = await loadEngineMenu(FOOD_PLACES[0].id, {
      enabled: () => true,
      links: {},
      loadCatalog,
    });
    expect(menu).toBeNull();
    expect(loadCatalog).not.toHaveBeenCalled();
  });
});

describe("T2 gastronomia: auth da superfície pública", () => {
  it("lista e detalhe são públicos; favoritos e pedidos exigem autenticação", () => {
    const slug = FOOD_PLACES[0].slug;
    expect(isPublicRuntimeRoute("/gastronomia")).toBe(true);
    expect(isPublicRuntimeRoute(`/gastronomia/${slug}`)).toBe(true);
    expect(requiresPreContextAuthentication("/gastronomia")).toBe(false);
    expect(requiresPreContextAuthentication(`/gastronomia/${slug}`)).toBe(false);
    // Favoritos/pedidos são telas de conta do motor: fora do runtime
    // público (o guard canônico exige sessão depois do bootstrap).
    expect(isPublicRuntimeRoute("/gastronomia/favoritos")).toBe(false);
    expect(isPublicRuntimeRoute("/gastronomia/pedidos")).toBe(false);
  });
});
