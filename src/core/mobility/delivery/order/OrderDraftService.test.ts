import { describe, expect, it } from "vitest";

import { OrderDraftService } from "./OrderDraftService";
import type { CreateOrderItemInput } from "./types";

const baseItem: CreateOrderItemInput = {
  name: "Prato feito",
  quantity: 2,
  unit_price: 25,
  addons_total: 6,
  line_total: 56,
  item_snapshot: {
    addons: [
      {
        addon_id: "addon-1",
        name: "Queijo extra",
        unit_price: 3,
        quantity: 2,
        total_price: 6,
      },
    ],
  },
};


const pizzaItem: CreateOrderItemInput = {
  name: "Pizza Grande - 2 sabores",
  quantity: 2,
  unit_price: 25,
  addons_total: 6,
  line_total: 56,
  item_snapshot: {
    base_unit_price: 25,
    addons: [
      { addon_id: "a1", name: "Queijo", unit_price: 3, quantity: 2, total_price: 6 },
    ],
    structured_item: {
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
    },
  },
};

function clonePizza(mutate: (structured: any) => void): CreateOrderItemInput {
  const item = structuredClone(pizzaItem) as any;
  mutate(item.item_snapshot.structured_item);
  return item;
}

describe("OrderDraftService.normalizeItems quantity e snapshot de addons", () => {
  it("aceita item e addon com quantity inteira fechando com addons_total", () => {
    const [item] = OrderDraftService.normalizeItems([baseItem]);
    expect(item.quantity).toBe(2);
    expect(item.item_snapshot?.addons?.[0]?.quantity).toBe(2);
  });

  it("recusa quantity fracionaria do item em vez de arredondar como dinheiro", () => {
    expect(() =>
      OrderDraftService.normalizeItems([
        { ...baseItem, quantity: 1.5, line_total: 43.5 },
      ]),
    ).toThrow(/quantity deve ser inteiro entre 1 e 1000/i);
  });

  it("recusa quantity zero, negativa ou acima do teto", () => {
    for (const quantity of [0, -1, 1001]) {
      expect(() =>
        OrderDraftService.normalizeItems([{ ...baseItem, quantity }]),
      ).toThrow(/quantity deve ser inteiro/i);
    }
  });

  it("recusa addon com quantity fracionaria no snapshot", () => {
    expect(() =>
      OrderDraftService.normalizeItems([
        {
          ...baseItem,
          addons_total: 4.5,
          line_total: 54.5,
          item_snapshot: {
            addons: [
              {
                name: "Queijo extra",
                unit_price: 3,
                quantity: 1.5,
                total_price: 4.5,
              },
            ],
          },
        },
      ]),
    ).toThrow(/addon 1: quantity deve ser inteiro/i);
  });

  it("recusa addon com total_price divergente de unit_price * quantity", () => {
    expect(() =>
      OrderDraftService.normalizeItems([
        {
          ...baseItem,
          item_snapshot: {
            addons: [
              {
                name: "Queijo extra",
                unit_price: 3,
                quantity: 2,
                total_price: 5,
              },
            ],
          },
        },
      ]),
    ).toThrow(/total_price divergente/i);
  });

  it("recusa snapshot detalhado cuja soma difere do addons_total cobrado", () => {
    expect(() =>
      OrderDraftService.normalizeItems([
        { ...baseItem, addons_total: 0, line_total: 50 },
      ]),
    ).toThrow(/soma dos addons do snapshot divergente de addons_total/i);
  });

  it("mantem snapshot vazio com addons_total generico (business/service)", () => {
    const [item] = OrderDraftService.normalizeItems([
      { ...baseItem, item_snapshot: { addons: [] } },
    ]);
    expect(item.addons_total).toBe(6);
    expect(item.item_snapshot?.addons).toEqual([]);
  });

  it("aceita base + ajuste de variante fechando com unit_price", () => {
    const [item] = OrderDraftService.normalizeItems([
      {
        ...baseItem,
        item_snapshot: {
          base_unit_price: 20,
          variant: { variant_id: "v1", name: " Grande ", price_adjustment: 5 },
          addons: baseItem.item_snapshot?.addons,
        },
      },
    ]);
    expect(item.item_snapshot?.variant?.name).toBe("Grande");
    expect(item.unit_price).toBe(25);
  });

  it("aceita ajuste negativo de variante mais barata", () => {
    const [item] = OrderDraftService.normalizeItems([
      {
        ...baseItem,
        item_snapshot: {
          base_unit_price: 30,
          variant: { variant_id: "v2", name: "Pequeno", price_adjustment: -5 },
          addons: baseItem.item_snapshot?.addons,
        },
      },
    ]);
    expect(item.item_snapshot?.variant?.price_adjustment).toBe(-5);
  });

  it("recusa base + ajuste divergente do unit_price cobrado", () => {
    expect(() =>
      OrderDraftService.normalizeItems([
        {
          ...baseItem,
          item_snapshot: {
            base_unit_price: 20,
            variant: { variant_id: "v1", name: "Grande", price_adjustment: 4 },
            addons: baseItem.item_snapshot?.addons,
          },
        },
      ]),
    ).toThrow(/base_unit_price \+ variant\.price_adjustment divergente/i);
  });

  it("recusa variante sem base, base negativa e base divergente sem variante", () => {
    expect(() =>
      OrderDraftService.normalizeItems([
        {
          ...baseItem,
          item_snapshot: {
            variant: { variant_id: "v1", name: "Grande", price_adjustment: 5 },
            addons: baseItem.item_snapshot?.addons,
          },
        },
      ]),
    ).toThrow(/base_unit_price e obrigatorio com variant/i);
    expect(() =>
      OrderDraftService.normalizeItems([
        {
          ...baseItem,
          item_snapshot: {
            base_unit_price: -1,
            addons: baseItem.item_snapshot?.addons,
          },
        },
      ]),
    ).toThrow(/base_unit_price nao pode ser negativo/i);
    expect(() =>
      OrderDraftService.normalizeItems([
        {
          ...baseItem,
          item_snapshot: {
            base_unit_price: 24,
            addons: baseItem.item_snapshot?.addons,
          },
        },
      ]),
    ).toThrow(/divergente de unit_price/i);
  });

  it("aceita structured_item pizza fechando com o cobrado", () => {
    const [item] = OrderDraftService.normalizeItems([pizzaItem]);
    expect((item.item_snapshot?.structured_item as any).kind).toBe("pizza");
  });

  it("recusa structured_item com breakdown divergente do cobrado", () => {
    expect(() =>
      OrderDraftService.normalizeItems([
        clonePizza((structured) => {
          structured.price_breakdown.unit_price = 22;
        }),
      ]),
    ).toThrow(/structured_item divergente de unit_price/i);
    expect(() =>
      OrderDraftService.normalizeItems([
        clonePizza((structured) => {
          structured.snapshot.quantity = 1;
        }),
      ]),
    ).toThrow(/structured_item divergente de unit_price/i);
  });

  it("recusa kind desconhecido e flavor fora da price_rule", () => {
    expect(() =>
      OrderDraftService.normalizeItems([
        clonePizza((structured) => {
          structured.kind = "sushi";
        }),
      ]),
    ).toThrow(/structured_item\.kind deve ser "pizza"/i);
    expect(() =>
      OrderDraftService.normalizeItems([
        clonePizza((structured) => {
          structured.snapshot.flavor_unit_price = 14;
          structured.price_breakdown.flavor_price = 14;
        }),
      ]),
    ).toThrow(/flavor_unit_price divergente da regra de preco/i);
    expect(() =>
      OrderDraftService.normalizeItems([
        clonePizza((structured) => {
          structured.snapshot.flavors[0].fraction = 0.25;
        }),
      ]),
    ).toThrow(/fracoes devem somar 1/i);
  });
});
