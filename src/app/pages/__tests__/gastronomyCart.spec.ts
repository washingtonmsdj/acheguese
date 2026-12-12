import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";



import { foodKind, openStatus } from "@/app/pages/nordeste/foodCatalog";

import type { PlaceMenu } from "@/app/pages/nordeste/foodMenus";

import { isCashPayment, parseChangeForCents, resolveLine, sanitizeStoredCart, useCart, validatePicks } from "@/app/pages/nordeste/useCart";



const MENU: PlaceMenu = {

  updatedAt: "2026-12-12",

  delivery: null,

  pickup: true,

  payments: ["Pix"],

  sections: [{

    id: "pratos",

    title: "Pratos",

    items: [{

      id: "p1",

      name: "Prato",

      priceCents: 2000,

      groups: [{ id: "extras", title: "Extras", min: 0, max: 2, options: [{ id: "ovo", name: "Ovo", priceCents: 300 }] }],

    }],

  }],

};



describe("integridade do carrinho de gastronomia", () => {

  it("opcao repetida nao cobra duas vezes", () => {

    const item = MENU.sections[0].items[0];

    expect(validatePicks(item, { extras: ["ovo", "ovo"] })).toHaveProperty("extras");

    expect(resolveLine(MENU, { key: "k", itemId: "p1", picks: { extras: ["ovo", "ovo"] }, qty: 1, note: "" })).toBeNull();

  });



  it("grupo removido do cardapio invalida a linha salva", () => {

    expect(resolveLine(MENU, { key: "k", itemId: "p1", picks: { antigo: ["x"] }, qty: 1, note: "" })).toBeNull();

  });



  it("faixa de horario igual nao-zero nao vira 24 horas", () => {

    const hours = { 1: [["08:00", "08:00"]] } as never;

    expect(openStatus(hours, new Date(2026, 11, 14, 12, 0))).toBe("fechado");

    const allDay = { 1: [["00:00", "00:00"]] } as never;

    expect(openStatus(allDay, new Date(2026, 11, 14, 12, 0))).toBe("aberto");

  });



  it("carrinho salvo duplicado funde e nao conta duas vezes", () => {

    const line = { key: "x", itemId: "p1", picks: { extras: ["ovo", "ovo"] }, qty: 15, note: " sem cebola " };

    const out = sanitizeStoredCart([line, { ...line, qty: 15 }, { ...line, qty: Number.NaN }, null, "lixo"]);

    expect(out).toHaveLength(1);

    expect(out[0].qty).toBe(20);

    expect(out[0].picks).toEqual({ extras: ["ovo"] });

    expect(out[0].note).toBe("sem cebola");

  });



  it("trocar de restaurante nao carrega nem grava carrinho do anterior", () => {

    window.localStorage.clear();

    const line = { key: "p1##", itemId: "p1", picks: {}, qty: 2, note: "" };

    window.localStorage.setItem("achegue-se:carrinho:v1:1", JSON.stringify([line]));

    const { result, rerender } = renderHook(({ id }) => useCart(id, MENU), { initialProps: { id: 1 } });

    expect(result.current.count).toBe(2);

    rerender({ id: 2 });

    expect(result.current.count).toBe(0);

    expect(window.localStorage.getItem("achegue-se:carrinho:v1:2")).toBeNull();

    expect(window.localStorage.getItem("achegue-se:carrinho:v1:1")).toContain("p1");

  });
  it("troco para: parse BRL e recusa invalido", () => {
    expect(parseChangeForCents("50")).toBe(5000);
    expect(parseChangeForCents("R$ 50,5")).toBe(5050);
    expect(parseChangeForCents("1.250,50")).toBe(125050);
    expect(parseChangeForCents("")).toBeNull();
    expect(parseChangeForCents("abc")).toBeNull();
    expect(parseChangeForCents("0")).toBeNull();
    expect(parseChangeForCents("-50")).toBeNull();
    expect(parseChangeForCents("50.5")).toBeNull();
  });
  it("categoria acentuada nao cai em Outros", () => {
    expect(foodKind("Lanchonete e hamb\u00farguer").short).toBe("Lanches");
    expect(foodKind("Caf\u00e9 e padaria").short).toBe("Caf\u00e9 e padaria");
    expect(foodKind("A\u00e7a\u00ed e sorveteria").short).toBe("A\u00e7a\u00ed");
    expect(foodKind("Acaraj\u00e9 e baiana").short).toBe("Acaraj\u00e9");
    expect(foodKind("lanchonete e hamburguer").short).toBe("Lanches");
  });
  it("pagamento em dinheiro livre do motor pede troco", () => {
    expect(isCashPayment("Dinheiro")).toBe(true);
    expect(isCashPayment("dinheiro na entrega")).toBe(true);
    expect(isCashPayment("Esp\u00e9cie")).toBe(true);
    expect(isCashPayment("Pix")).toBe(false);
    expect(isCashPayment("Cart\u00e3o na entrega")).toBe(false);
  });
});
