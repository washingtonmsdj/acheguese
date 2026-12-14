import { describe, expect, it } from "vitest";
import { parseOrderItem } from "../../delivery/services/OrderDeliverySSOTService";

/**
 * Cast do item_snapshot na leitura (parseOrderItem): o snapshot e
 * detalhe opcional (cozinha/recibo), o cobrado vive nas colunas ja
 * validadas (quantity/unit_price/addons_total/line_total, que seguem
 * lancando "Pedido corrompido"). Detalhe corrompido nao derruba o
 * pedido inteiro nem sai fingido: vira ausencia declarada (null),
 * espelhando as invariantes da escrita (OrderDraftService) como
 * conjunto provado -- nome provado fica para a cozinha, dinheiro/
 * quantidade sem prova caem juntos, chave desconhecida nao atravessa.
 */
function makeRow(snapshot: unknown, overrides: Record<string, unknown> = {}) {
  return {
    id: "i1",
    order_id: "o1",
    name: "Pizza",
    quantity: 1,
    unit_price: 50,
    addons_total: 10,
    line_total: 60,
    item_snapshot: snapshot,
    metadata: {},
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
    ...overrides,
  };
}

const validSnapshot = {
  base_unit_price: 45,
  image_url: "https://example.invalid/pizza.jpg",
  variant: { variant_id: "v1", name: "Grande", price_adjustment: 5 },
  addons: [
    { addon_id: "a1", name: "Borda", unit_price: 5, quantity: 2, total_price: 10 },
  ],
  special_instructions: "sem cebola",
  description: "Pizza de mussarela",
  structured_item: null,
};

describe("parseOrderItem — cast do item_snapshot fechado na origem", () => {
  it("snapshot valido sai intacto e chave desconhecida nao atravessa", () => {
    const item = parseOrderItem(
      makeRow({ ...validSnapshot, segredo_interno: "nao-vaza", addons: [
        { ...validSnapshot.addons[0], campo_extra: 1 },
      ] }),
    );
    expect(item.item_snapshot).toEqual(validSnapshot);
  });

  it("snapshot nao-objeto e addons nao-array viram ausencia, sem derrubar o item", () => {
    for (const snapshot of [null, "texto", 42, []]) {
      const item = parseOrderItem(makeRow(snapshot));
      expect(item.line_total).toBe(60);
      expect(item.item_snapshot.addons).toEqual([]);
      expect(item.item_snapshot.variant).toBeNull();
      expect(item.item_snapshot.description).toBeNull();
    }
    const item = parseOrderItem(makeRow({ addons: "Borda" }));
    expect(item.item_snapshot.addons).toEqual([]);
  });

  it("entrada de addon nao-objeto ou sem nome provado cai; nome provado fica com dinheiro ausente", () => {
    const item = parseOrderItem(
      makeRow({
        addons: [
          null,
          "Borda",
          42,
          [],
          { name: { evil: true }, unit_price: 5, quantity: 1, total_price: 5 },
          { name: "   ", unit_price: 5, quantity: 1, total_price: 5 },
          {
            name: "  Borda  ",
            addon_id: { evil: true },
            unit_price: -4,
            quantity: 0,
            total_price: 0,
          },
          {
            name: "Queijo",
            addon_id: " a2 ",
            unit_price: 5,
            quantity: 1,
            total_price: 5,
          },
        ],
      }),
    );
    expect(item.item_snapshot.addons).toEqual([
      {
        addon_id: null,
        name: "Borda",
        unit_price: null,
        quantity: null,
        total_price: null,
      },
      {
        addon_id: "a2",
        name: "Queijo",
        unit_price: 5,
        quantity: 1,
        total_price: 5,
      },
    ]);
  });

  it("addons provados cuja soma diverge de addons_total perdem o dinheiro, nao o nome", () => {
    const item = parseOrderItem(
      makeRow({
        addons: [
          { name: "Borda", unit_price: 5, quantity: 1, total_price: 5 },
          { name: "Queijo", unit_price: 3, quantity: 1, total_price: 3 },
        ],
      }),
    );
    // addons_total cobrado e 10; detalhe soma 8: nao prova nenhum dos dois.
    expect(
      item.item_snapshot.addons.map((addon) => [
        addon.name,
        addon.unit_price,
        addon.quantity,
        addon.total_price,
      ]),
    ).toEqual([
      ["Borda", null, null, null],
      ["Queijo", null, null, null],
    ]);
    expect(item.addons_total).toBe(10);
  });

  it("base/variante so saem provados fechando com unit_price; nome da variante fica", () => {
    // base texto + variante sem nome provado: tudo ausencia.
    let item = parseOrderItem(
      makeRow({
        base_unit_price: "45",
        variant: { variant_id: "v1", name: { evil: true }, price_adjustment: 5 },
        addons: [],
      }),
    );
    expect(item.item_snapshot.base_unit_price).toBeUndefined();
    expect(item.item_snapshot.variant).toBeNull();

    // ajuste texto: nome fica, ajuste e base caem (sem fechamento).
    item = parseOrderItem(
      makeRow({
        base_unit_price: 45,
        variant: { variant_id: { evil: true }, name: " Grande ", price_adjustment: "5" },
        addons: [],
      }),
    );
    expect(item.item_snapshot.base_unit_price).toBeUndefined();
    expect(item.item_snapshot.variant).toEqual({
      variant_id: null,
      name: "Grande",
      price_adjustment: null,
    });

    // fechamento divergente (45 + 4 != 50): idem, sem fingir ajuste.
    item = parseOrderItem(
      makeRow({
        base_unit_price: 45,
        variant: { variant_id: "v1", name: "Grande", price_adjustment: 4 },
        addons: [],
      }),
    );
    expect(item.item_snapshot.base_unit_price).toBeUndefined();
    expect(item.item_snapshot.variant?.price_adjustment).toBeNull();
    expect(item.item_snapshot.variant?.name).toBe("Grande");

    // base sozinha fechando com unit_price fica; divergente cai.
    item = parseOrderItem(makeRow({ base_unit_price: 50, addons: [] }));
    expect(item.item_snapshot.base_unit_price).toBe(50);
    item = parseOrderItem(makeRow({ base_unit_price: 49, addons: [] }));
    expect(item.item_snapshot.base_unit_price).toBeUndefined();
  });

  it("texto do snapshot corrompido ou em branco vira null, nunca objeto para a tela", () => {
    const item = parseOrderItem(
      makeRow({
        image_url: { href: "x" },
        description: 42,
        special_instructions: ["sem cebola"],
        addons: [],
      }),
    );
    expect(item.item_snapshot.image_url).toBeNull();
    expect(item.item_snapshot.description).toBeNull();
    expect(item.item_snapshot.special_instructions).toBeNull();

    const blank = parseOrderItem(
      makeRow({ image_url: "  ", description: "", special_instructions: null, addons: [] }),
    );
    expect(blank.item_snapshot.image_url).toBeNull();
    expect(blank.item_snapshot.description).toBeNull();
    expect(blank.item_snapshot.special_instructions).toBeNull();
  });

  it("structured_item corrompido ou divergente do cobrado vira null; valido fica", () => {
    const pizza = {
      kind: "pizza",
      snapshot: {
        item_id: "i1",
        item_name: "Pizza",
        niche_key: "pizza",
        size: { size_id: "s1", name: "Grande", base_price: 10, max_flavors: 2 },
        flavors: [
          { flavor_id: "f1", name: "Mussarela", fraction: 0.5, unit_price_at_purchase: 10 },
          { flavor_id: "f2", name: "Calabresa", fraction: 0.5, unit_price_at_purchase: 14 },
        ],
        flavor_count: 2,
        price_rule: "weighted_average",
        flavor_unit_price: 12,
        edge: { edge_id: "e1", name: "Catupiry", price: 2 },
        dough: { dough_id: "d1", name: "Tradicional", price_adjustment: 1 },
        addons: [{ addon_id: "a1", name: "Queijo", price: 3, quantity: 2 }],
        quantity: 2,
        unit_price: 25,
        line_total: 56,
      },
      price_breakdown: {
        size_price: 10,
        flavor_price: 12,
        dough_price: 1,
        edge_price: 2,
        addons_total: 6,
        unit_price: 25,
        line_total: 56,
      },
    };
    const row = {
      quantity: 2,
      unit_price: 25,
      addons_total: 6,
      line_total: 56,
    };
    const valid = parseOrderItem(
      makeRow({ base_unit_price: 25, addons: [], structured_item: pizza }, row),
    );
    expect(valid.item_snapshot.structured_item).toEqual(pizza);

    for (const structured of [
      "pizza",
      { kind: "sushi", snapshot: {}, price_breakdown: {} },
      // divergente do cobrado: breakdown diz outro unit_price
      {
        ...pizza,
        price_breakdown: { ...pizza.price_breakdown, unit_price: 99 },
      },
    ]) {
      const item = parseOrderItem(
        makeRow({ addons: [], structured_item: structured }, row),
      );
      expect(item.item_snapshot.structured_item).toBeNull();
      expect(item.line_total).toBe(56);
    }
  });
});
