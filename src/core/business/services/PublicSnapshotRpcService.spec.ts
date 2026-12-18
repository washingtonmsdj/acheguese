import { beforeEach, describe, expect, it, vi } from "vitest";

const callRPC = vi.fn();
const getVisibleForEntity = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  callRPC: (...args: unknown[]) => callRPC(...args),
}));

vi.mock("@/core/contact", () => ({
  EntityContactService: {
    getVisibleForEntity: (...args: unknown[]) => getVisibleForEntity(...args),
  },
}));

import { PublicSnapshotRpcService } from "./PublicSnapshotRpcService";

const PARAMS = {
  state: "ba",
  city: "salvador",
  territorySlug: "pituba",
  slug: "restaurante-central",
};

function businessPayload(overrides: Record<string, unknown> = {}) {
  return {
    identity: {
      profileId: "profile-1",
      businessId: "business-data-1",
      slug: "restaurante-central",
      displayName: "Restaurante Central",
      canonicalBusinessUrl: "/ba/salvador/pituba/empresas/restaurante-central",
      injected: "x",
    },
    institutional: {
      name: "Restaurante Central",
      description: "Comida regional",
      category: "restaurante",
      photos: ["/banner.jpg", 42, ""],
      addressText: null,
      locationText: null,
      phone: "71999990000",
      whatsapp: "71999990000",
      email: "cru@example.com",
      openStatus: { open: "sim", todayHours: 42 },
      rating: "4.7",
      reviewCount: -3,
      business: {
        id: "profile-1",
        profile_id: "profile-1",
        business_data_id: "business-data-1",
        name: "Restaurante Central",
        category: "categoria-inventada",
        phone: "71999990000",
        whatsapp: "71999990000",
        email: "cru@example.com",
        address: {
          street: "Rua A",
          number: "10",
          latitude: 999,
          longitude: -38.5,
        },
        location: { name: "Pituba", full_name: "Pituba, Salvador - BA" },
        tem_delivery: "true",
        is_premium: "true",
        is_verified: "true",
        rating: "5",
        total_reviews: 2.5,
        status: "inventado",
        metadata: { segredo: "nao-atravessa", modos_atendimento: ["delivery", "voo"] },
        injected: true,
      },
    },
    verticals: {
      activeVerticals: ["gastronomy", "mobility", "gastronomy"],
      primaryVertical: "mobility",
      canonicalVerticalUrl: "https://evil.example/x",
      verticalPublicUrls: { gastronomy: "/g", education: "//evil.example" },
    },
    gastronomyPreview: [
      {
        id: "item-1",
        name: "Moqueca",
        priceFrom: "42",
        priceLabel: "A partir de R$ 42,00",
        menuUrl: "/cardapio",
      },
      { id: "item-2", name: 42, priceLabel: "x", menuUrl: "/cardapio" },
    ],
    seo: {
      title: "Restaurante Central | Achegue-se",
      description: "Comida regional",
      canonical: "/ba/salvador/pituba/empresas/restaurante-central",
      robots: "index, follow, tudo",
      schemaType: "Inventado",
      hasLocalBusinessSchema: "true",
      hasRestaurantSchema: true,
    },
    routing: { injected: true },
    ...overrides,
  };
}

function gastronomyPayload() {
  const base = businessPayload();
  return {
    ...base,
    gastronomy: {
      profile: {
        id: "gastro-1",
        business_id: "business-data-1",
        cuisine_type: "regional",
        cuisine_subtypes: ["baiana", 42],
        price_range: "$$$$$",
        delivery_enabled: "true",
        takeout_enabled: true,
        dine_in_enabled: false,
        delivery_fee: "8",
        minimum_order: 25.999,
        accepts_reservations: "true",
        status: "inventado",
        metadata: { segredo: "nao-atravessa" },
        created_at: "2026-01-01",
        updated_at: "2026-01-02",
      },
      business: {
        id: "profile-1",
        profile_id: "profile-1",
        business_data_id: "business-data-1",
        name: "Restaurante Central",
        phone: "71999990000",
        rating: "5",
        gastronomy_profile: { segredo: true },
      },
      menu: {
        id: "menu-1",
        business_id: "business-data-1",
        name: "Cardapio",
        is_active: "true",
        categories: [
          {
            id: "cat-1",
            menu_id: "menu-1",
            name: "Pratos",
            is_available: true,
            items: [
              {
                id: "item-1",
                category_id: "cat-1",
                name: "Moqueca",
                base_price: 42.5,
                is_available: true,
                metadata: { orders_count: 7, segredo: "x" },
                variants: [
                  { id: "v-1", item_id: "item-1", name: "Grande", price_adjustment: 10, is_available: true },
                  { id: "v-2", item_id: "item-1", name: "Quebrada", price_adjustment: "10" },
                ],
                addons: [
                  { id: "a-1", item_id: "item-1", name: "Farofa", price: 5, max_quantity: 0, is_available: true },
                  { id: "a-2", item_id: "item-1", name: "Negativo", price: -1 },
                ],
                availability: [
                  { id: "av-1", item_id: "item-1", day_of_week: 9, start_time: "11:00", end_time: "22:00" },
                ],
              },
              { id: "item-2", category_id: "cat-1", name: "Preco texto", base_price: "30" },
              { id: "item-3", category_id: "cat-1", name: "Preco quebrado", base_price: 30.999 },
            ],
          },
          { id: "cat-2", name: 42, items: [] },
        ],
      },
      promotions: [
        {
          id: "promo-1",
          business_id: "business-data-1",
          title: "Dez por cento",
          discount_type: "percentage",
          discount_value: 150,
          applicable_items: ["item-1"],
          valid_from: "2026-01-01",
          valid_until: "2026-12-31",
          is_active: true,
        },
        {
          id: "promo-2",
          business_id: "business-data-1",
          title: "Valida",
          discount_type: "percentage",
          discount_value: 10,
          rules: { segredo: true },
          applicable_items: ["item-1", 42],
          valid_from: "2026-01-01",
          valid_until: "2026-12-31",
          is_active: true,
        },
      ],
      hasUsefulMenuContent: "true",
      commerce: {
        businessDataId: "business-data-1",
        deliveryEnabled: "true",
        takeoutEnabled: true,
        dineInEnabled: false,
        minimumOrder: "25",
        deliveryFee: 8,
        currency: "USD",
      },
    },
    seo: {
      ...(base.seo as Record<string, unknown>),
      canonicalGastronomyUrl: "https://evil.example/cardapio",
      canonicalBusinessUrl: "/empresa",
      shouldNoIndex: "true",
    },
  };
}

describe("PublicSnapshotRpcService - parser profundo", () => {
  beforeEach(() => {
    callRPC.mockReset();
    getVisibleForEntity.mockReset();
    getVisibleForEntity.mockResolvedValue({});
  });

  it("campo profundo corrompido vira ausencia, selo nao concede e contato cru nao atravessa", async () => {
    callRPC.mockResolvedValue({ data: businessPayload(), error: null });

    const snapshot = await PublicSnapshotRpcService.getBusinessSnapshotBySlug(PARAMS);

    expect(snapshot).not.toBeNull();
    expect(snapshot?.institutional.rating).toBe(0);
    expect(snapshot?.institutional.reviewCount).toBe(0);
    expect(snapshot?.institutional.photos).toEqual(["/banner.jpg"]);
    expect(snapshot?.institutional.openStatus).toEqual({ open: null, todayHours: null });
    expect(snapshot?.institutional.phone).toBeUndefined();
    expect(snapshot?.institutional.business.phone).toBeUndefined();
    expect(snapshot?.institutional.business.is_premium).toBe(false);
    expect(snapshot?.institutional.business.is_verified).toBe(false);
    expect(snapshot?.institutional.business.category).toBe("outros");
    expect(snapshot?.institutional.business.status).toBe("inactive");
    expect(snapshot?.institutional.business.rating).toBe(0);
    expect(snapshot?.institutional.business.address?.latitude).toBeNull();
    expect(snapshot?.institutional.business.address?.longitude).toBe(-38.5);
    expect(snapshot?.institutional.addressText).toBe("Rua A, 10");
    expect(snapshot?.institutional.locationText).toBe("Pituba, Salvador - BA");
    expect(snapshot?.institutional.business.modos_atendimento).toEqual(["delivery"]);
    expect(snapshot?.institutional.business.metadata).toBeUndefined();
    expect(snapshot?.institutional.business).not.toHaveProperty("injected");
    expect(snapshot).not.toHaveProperty("routing");
    expect(snapshot?.verticals.activeVerticals).toEqual(["gastronomy"]);
    expect(snapshot?.verticals.primaryVertical).toBeNull();
    expect(snapshot?.verticals.canonicalVerticalUrl).toBeNull();
    expect(snapshot?.verticals.verticalPublicUrls).toEqual({ gastronomy: "/g" });
    expect(snapshot?.gastronomyPreview).toHaveLength(1);
    expect(snapshot?.gastronomyPreview[0]?.priceFrom).toBeUndefined();
    expect(snapshot?.seo.robots).toBe("noindex, follow");
    expect(snapshot?.seo.schemaType).toBe("LocalBusiness");
    expect(snapshot?.seo.hasLocalBusinessSchema).toBe(false);
  });

  it("essencial corrompido e erro, nao empresa inexistente (sem 404 falso)", async () => {
    callRPC.mockResolvedValue({
      data: businessPayload({
        seo: { canonical: "https://evil.example/x" },
      }),
      error: null,
    });
    await expect(
      PublicSnapshotRpcService.getBusinessSnapshotBySlug(PARAMS),
    ).rejects.toThrow("Não foi possível carregar a empresa.");

    callRPC.mockResolvedValue({
      data: businessPayload({
        identity: { profileId: "profile-1", slug: 42, canonicalBusinessUrl: "/x" },
      }),
      error: null,
    });
    await expect(
      PublicSnapshotRpcService.getBusinessSnapshotBySlug(PARAMS),
    ).rejects.toThrow("Não foi possível carregar a empresa.");
  });

  it("erro de RPC rejeita e data null sem erro e o unico nao-encontrado", async () => {
    const rpcError = new Error("rpc fora do ar");
    callRPC.mockResolvedValue({ data: null, error: rpcError });
    await expect(
      PublicSnapshotRpcService.getBusinessSnapshotBySlug(PARAMS),
    ).rejects.toBe(rpcError);

    callRPC.mockRejectedValue(new Error("rede caiu"));
    await expect(
      PublicSnapshotRpcService.getBusinessSnapshotBySlug(PARAMS),
    ).rejects.toThrow("rede caiu");

    callRPC.mockResolvedValue({ data: null, error: null });
    await expect(
      PublicSnapshotRpcService.getBusinessSnapshotBySlug(PARAMS),
    ).resolves.toBeNull();

    callRPC.mockResolvedValue({ data: null, error: null });
    await expect(
      PublicSnapshotRpcService.getGastronomySnapshotBySlug(PARAMS),
    ).resolves.toBeNull();

    callRPC.mockResolvedValue({ data: { identity: 42 }, error: null });
    await expect(
      PublicSnapshotRpcService.getGastronomySnapshotBySlug(PARAMS),
    ).rejects.toThrow("Não foi possível carregar o cardápio público.");
  });

  it("gastronomia: menu/promocao/commerce profundos parseados sem preco fingido", async () => {
    callRPC.mockResolvedValue({ data: gastronomyPayload(), error: null });

    const snapshot = await PublicSnapshotRpcService.getGastronomySnapshotBySlug(PARAMS);

    expect(snapshot).not.toBeNull();
    expect(snapshot?.gastronomy.profile.price_range).toBe("$$");
    expect(snapshot?.gastronomy.profile.status).toBe("inactive");
    expect(snapshot?.gastronomy.profile.delivery_fee).toBeUndefined();
    expect(snapshot?.gastronomy.profile.minimum_order).toBeUndefined();
    expect(snapshot?.gastronomy.profile.accepts_reservations).toBe(false);
    expect(snapshot?.gastronomy.profile.metadata).toEqual({});
    // modos delivery do institucional mantem a promessa coerente (legado).
    expect(snapshot?.gastronomy.profile.delivery_enabled).toBe(true);
    expect(snapshot?.gastronomy.business.phone).toBeUndefined();
    expect(snapshot?.gastronomy.business.rating).toBe(0);
    expect(snapshot?.gastronomy.business.gastronomy_profile.id).toBe("gastro-1");
    expect(snapshot?.gastronomy.menu?.is_active).toBe(false);
    expect(snapshot?.gastronomy.menu?.categories).toHaveLength(1);
    const items = snapshot?.gastronomy.menu?.categories[0]?.items ?? [];
    expect(items.map((item) => item.id)).toEqual(["item-1"]);
    expect(items[0]?.metadata).toEqual({ orders_count: 7 });
    expect(items[0]?.variants?.map((variant) => variant.id)).toEqual(["v-1"]);
    expect(items[0]?.addons?.map((addon) => addon.id)).toEqual(["a-1"]);
    expect(items[0]?.addons?.[0]?.max_quantity).toBe(1);
    expect(items[0]?.availability).toEqual([]);
    expect(snapshot?.gastronomy.promotions.map((promo) => promo.id)).toEqual(["promo-2"]);
    expect(snapshot?.gastronomy.promotions[0]?.rules).toEqual({});
    expect(snapshot?.gastronomy.promotions[0]?.applicable_items).toEqual(["item-1"]);
    expect(snapshot?.gastronomy.hasUsefulMenuContent).toBe(false);
    expect(snapshot?.gastronomy.commerce.deliveryEnabled).toBe(false);
    expect(snapshot?.gastronomy.commerce.minimumOrder).toBeNull();
    expect(snapshot?.gastronomy.commerce.deliveryFee).toBe(8);
    expect(snapshot?.gastronomy.commerce.currency).toBe("BRL");
    expect(snapshot?.seo.canonicalGastronomyUrl).toBe(snapshot?.seo.canonical);
    expect(snapshot?.seo.shouldNoIndex).toBe(false);
  });

  it("erro RPC/transporte propaga (erro != empresa ausente); ausencia segue null", async () => {
    const rpcError = new Error("postgrest 57014");
    callRPC.mockResolvedValue({ data: null, error: rpcError });
    await expect(
      PublicSnapshotRpcService.getBusinessSnapshotBySlug(PARAMS),
    ).rejects.toBe(rpcError);

    const transportError = new Error("network down");
    callRPC.mockRejectedValue(transportError);
    await expect(
      PublicSnapshotRpcService.getBusinessSnapshotBySlug(PARAMS),
    ).rejects.toBe(transportError);

    callRPC.mockResolvedValue({ data: null, error: null });
    await expect(
      PublicSnapshotRpcService.getBusinessSnapshotBySlug(PARAMS),
    ).resolves.toBeNull();
  });

  it("payload valido atravessa com valores provados", async () => {
    const payload = businessPayload();
    (payload.institutional as Record<string, unknown>).rating = 4.7;
    (payload.institutional as Record<string, unknown>).reviewCount = 25;
    callRPC.mockResolvedValue({ data: payload, error: null });

    const snapshot = await PublicSnapshotRpcService.getBusinessSnapshotBySlug(PARAMS);
    expect(snapshot?.institutional.rating).toBe(4.7);
    expect(snapshot?.institutional.reviewCount).toBe(25);
    expect(snapshot?.identity.displayName).toBe("Restaurante Central");
  });
});
