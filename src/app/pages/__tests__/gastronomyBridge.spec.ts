import { describe, expect, it } from "vitest";

import { placeAttributeLabels, type PlaceAttributes, type PlaceMenu } from "@/app/pages/nordeste/foodMenus";
import {
  engineToPlaceMenu,
  FULFILLMENT_TO_ENGINE,
  placeMenuToEngine,
} from "@/app/pages/nordeste/gastronomyBridge";

const MENU: PlaceMenu = {
  updatedAt: "2026-12-11",
  delivery: { feeCents: 500, minOrderCents: 2000, estimate: "30–45 min" },
  pickup: true,
  payments: ["Pix", "Dinheiro"],
  sections: [
    {
      id: "pratos",
      title: "Pratos",
      items: [
        {
          id: "p1",
          name: "Prato",
          description: "Descrição",
          priceCents: 2200,
          tag: "Mais pedido",
          groups: [
            { id: "tam", title: "Tamanho", min: 1, max: 1, options: [{ id: "m", name: "Médio", priceCents: 0 }, { id: "g", name: "Grande", priceCents: 400 }] },
            { id: "extras", title: "Extras", min: 0, max: 2, options: [{ id: "ovo", name: "Ovo", priceCents: 300 }] },
          ],
        },
        { id: "p2", name: "Simples", priceCents: 1800 },
      ],
    },
  ],
};

const ATTRIBUTES: PlaceAttributes = {
  cuisine_type: "baiana",
  cuisine_subtypes: ["acarajé", "moqueca"],
  price_range: "$$",
  dine_in_enabled: true,
  accepts_reservations: true,
  has_parking: false,
  has_wifi: true,
  has_accessibility: true,
  has_kids_area: false,
  has_live_music: true,
  seating_capacity: 40,
};

describe("ponte portal ↔ motor de Gastronomia", () => {
  it("converte centavos em reais e projeta grupos em variantes/adicionais", () => {
    const { menu, operation } = placeMenuToEngine("biz-1", MENU);
    const item = menu.categories[0].items[0];
    expect(item.base_price).toBe(22);
    expect(item.variants?.map((v) => v.price_adjustment)).toEqual([0, 4]);
    expect(item.variants?.[0].is_default).toBe(true);
    expect(item.addons?.[0]).toMatchObject({ name: "Ovo", price: 3, max_quantity: 1 });
    expect(operation).toMatchObject({
      delivery_enabled: true,
      takeout_enabled: true,
      delivery_fee: 5,
      minimum_order: 20,
      delivery_time_min: 30,
      delivery_time_max: 45,
    });
  });

  it("volta exatamente ao mesmo cardápio (ida e volta)", () => {
    const back = engineToPlaceMenu(placeMenuToEngine("biz-1", MENU), MENU.payments);
    expect(back).toEqual(MENU);
  });

  it("sem entrega e sem taxa informada", () => {
    const noDelivery = placeMenuToEngine("b", { ...MENU, delivery: null, pickup: false });
    expect(noDelivery.operation.delivery_enabled).toBe(false);
    expect(engineToPlaceMenu(noDelivery, []).delivery).toBeNull();

    const combine = placeMenuToEngine("b", { ...MENU, delivery: { feeCents: null } });
    expect(combine.operation.delivery_fee).toBeUndefined();
    expect(engineToPlaceMenu(combine, []).delivery?.feeCents).toBeNull();
  });

  it("cardápio do motor sem metadados do portal vira grupos a partir de variantes e adicionais", () => {
    const bundle = placeMenuToEngine("b", MENU);
    for (const item of bundle.menu.categories[0].items) item.metadata = {};
    const menu = engineToPlaceMenu(bundle, []);
    const groups = menu.sections[0].items[0].groups ?? [];
    expect(groups.map((g) => [g.title, g.min, g.max])).toEqual([["Opção", 1, 1], ["Adicionais", 0, 1]]);
    expect(groups[0].options.map((o) => o.priceCents)).toEqual([0, 400]);
  });

  it("não mostra categoria nem item indisponível", () => {
    const bundle = placeMenuToEngine("b", MENU);
    bundle.menu.categories[0].items[1].is_available = false;
    expect(engineToPlaceMenu(bundle, []).sections[0].items.map((i) => i.id)).toEqual(["p1"]);
    bundle.menu.categories[0].is_available = false;
    expect(engineToPlaceMenu(bundle, []).sections).toEqual([]);
  });

  it("seção só com itens indisponíveis não sobrevive vazia (O12.2-1)", () => {
    const bundle = placeMenuToEngine("b", MENU);
    for (const item of bundle.menu.categories[0].items) item.is_available = false;
    expect(engineToPlaceMenu(bundle, []).sections).toEqual([]);
  });

  it("portalGroups com priceCents corrompido cai para reconstrução (O12.2-2)", () => {
    for (const bad of [-1, 1.5, "400", Number.NaN]) {
      const bundle = placeMenuToEngine("b", MENU);
      const meta = bundle.menu.categories[0].items[0].metadata as {
        portalGroups: { options: { priceCents: unknown }[] }[];
      };
      meta.portalGroups[0].options[1].priceCents = bad;
      const groups = engineToPlaceMenu(bundle, []).sections[0].items[0].groups ?? [];
      // Reconstruído de variantes/adicionais, nunca o valor corrompido.
      expect(groups.map((g) => g.title)).toEqual(["Opção", "Adicionais"]);
      expect(groups[0].options.map((o) => o.priceCents)).toEqual([0, 400]);
    }
  });

  it("opção indisponível no motor sai do portalGroups; obrigatório vazio derruba o item (O12.2-2)", () => {
    const bundle = placeMenuToEngine("b", MENU);
    bundle.menu.categories[0].items[0].addons![0].is_available = false;
    const item = engineToPlaceMenu(bundle, []).sections[0].items[0];
    expect(item.groups?.map((g) => g.id)).toEqual(["tam"]);

    const bundle2 = placeMenuToEngine("b", MENU);
    for (const v of bundle2.menu.categories[0].items[0].variants!) v.is_available = false;
    expect(engineToPlaceMenu(bundle2, []).sections[0].items.map((i) => i.id)).toEqual(["p2"]);
  });

  it("preço zero ou negativo não vira item vendável (O12.2-3)", () => {
    for (const bad of [0, -5]) {
      const bundle = placeMenuToEngine("b", MENU);
      bundle.menu.categories[0].items[0].base_price = bad;
      expect(engineToPlaceMenu(bundle, []).sections[0].items.map((i) => i.id)).toEqual(["p2"]);
    }
    const bundle = placeMenuToEngine("b", MENU);
    for (const item of bundle.menu.categories[0].items) item.base_price = 0;
    expect(engineToPlaceMenu(bundle, []).sections).toEqual([]);
  });

  it("atributos declarados atravessam 1:1 nos dois sentidos", () => {
    const withAttributes: PlaceMenu = { ...MENU, attributes: ATTRIBUTES };
    const bundle = placeMenuToEngine("biz-1", withAttributes);
    expect(bundle.operation).toMatchObject(ATTRIBUTES);
    expect(engineToPlaceMenu(bundle, MENU.payments)).toEqual(withAttributes);
  });

  it("sem atributos não fabrica false nem faixa de preço", () => {
    const bundle = placeMenuToEngine("biz-1", MENU);
    for (const field of Object.keys(ATTRIBUTES)) {
      expect(bundle.operation).not.toHaveProperty(field);
    }
    expect(engineToPlaceMenu(bundle, MENU.payments)).not.toHaveProperty("attributes");
    // Recorte parcial/fora do contrato também não vira meia declaração.
    const partial = placeMenuToEngine("biz-1", MENU);
    partial.operation.cuisine_type = "baiana";
    expect(engineToPlaceMenu(partial, [])).not.toHaveProperty("attributes");
  });

  it("vitrine só rotula o positivo declarado", () => {
    expect(placeAttributeLabels(ATTRIBUTES)).toEqual([
      "Atendimento no local",
      "Aceita reservas",
      "Wi-Fi",
      "Acessibilidade",
      "Música ao vivo",
      "40 lugares",
    ]);
    const none = { ...ATTRIBUTES, dine_in_enabled: false, accepts_reservations: false, has_wifi: false, has_accessibility: false, has_live_music: false, seating_capacity: 0 };
    expect(placeAttributeLabels(none)).toEqual([]);
  });

  it("modos de atendimento têm correspondência no motor", () => {
    expect(FULFILLMENT_TO_ENGINE).toEqual({ entrega: "delivery", retirada: "takeout" });
  });
});
