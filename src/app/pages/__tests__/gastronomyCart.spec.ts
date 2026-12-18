import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";



import { foodKind, openStatus } from "@/app/pages/nordeste/foodCatalog";

import type { PlaceMenu } from "@/app/pages/nordeste/foodMenus";

import { buildOrderText, isCashPayment, itemUnitCents, MAX_CART_LINES, parseChangeForCents, resolveLine, safeFeeCents, safeMinOrderCents, safePriceCents, sanitizeStoredCart, sendOrderMessage, useCart, validatePicks } from "@/app/pages/nordeste/useCart";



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



  it("faixa igual (inclusive 00:00-00:00) nao vira 24 horas; 24h e 00:00-23:59", () => {

    const hours = { 1: [["08:00", "08:00"]] } as never;

    expect(openStatus(hours, new Date(2026, 11, 14, 12, 0))).toBe("fechado");

    // Regra SSOT (onda 15): 00:00-00:00 e dia fechado/invalido, nunca 24h.
    const closedDay = { 1: [["00:00", "00:00"]] } as never;

    expect(openStatus(closedDay, new Date(2026, 11, 14, 12, 0))).toBe("fechado");

    const allDay = { 1: [["00:00", "23:59"]] } as never;

    expect(openStatus(allDay, new Date(2026, 11, 14, 12, 0))).toBe("aberto");
    expect(openStatus(allDay, new Date(2026, 11, 14, 23, 59))).toBe("aberto");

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

describe("saneamento da sacola do Nordeste (onda 208)", () => {
  const line = { key: "k", itemId: "p1", picks: {}, qty: 1, note: "" };

  it("preco sujo do cardapio nao vira total negativo nem NaN", () => {
    const menuCom = (priceCents: number, optCents = 300): PlaceMenu => ({
      ...MENU,
      sections: [{
        ...MENU.sections[0],
        items: [{
          ...MENU.sections[0].items[0],
          priceCents,
          groups: [{ id: "extras", title: "Extras", min: 0, max: 2, options: [{ id: "ovo", name: "Ovo", priceCents: optCents }] }],
        }],
      }],
    });
    expect(resolveLine(menuCom(Number.NaN), line)).toBeNull();
    expect(resolveLine(menuCom(-500), line)).toBeNull();
    expect(resolveLine(menuCom(2000, Number.POSITIVE_INFINITY), { ...line, picks: { extras: ["ovo"] } })).toBeNull();
    const desconto = resolveLine(menuCom(2000, -3000), { ...line, picks: { extras: ["ovo"] }, qty: 3 });
    expect(desconto?.unitCents).toBe(0);
    expect(desconto?.totalCents).toBe(0);
  });

  it("quantidade da linha e saneada na resolucao", () => {
    expect(resolveLine(MENU, { ...line, qty: Number.POSITIVE_INFINITY })).toBeNull();
    expect(resolveLine(MENU, { ...line, qty: -2 })).toBeNull();
    expect(resolveLine(MENU, { ...line, qty: 999 })?.qty).toBe(20);
    expect(resolveLine(MENU, { ...line, qty: 2.9 })?.qty).toBe(2);
  });

  it("carrinho salvo tem teto de linhas e ids limpos", () => {
    const muitas = Array.from({ length: 150 }, (_, i) => ({ key: "x", itemId: "p" + i, picks: {}, qty: 1, note: "" }));
    expect(sanitizeStoredCart(muitas)).toHaveLength(MAX_CART_LINES);
    expect(sanitizeStoredCart([
      { ...line, itemId: "  " },
      { ...line, picks: { extras: [""] } },
      { ...line, picks: { " ": ["ovo"] } },
    ])).toHaveLength(0);
  });

  it("adicionar com opcao repetida nao some da sacola", () => {
    window.localStorage.clear();
    const { result } = renderHook(() => useCart(7, MENU));
    act(() => result.current.add("p1", { extras: ["ovo", "ovo"] }, 2, " sem cebola "));
    expect(result.current.count).toBe(2);
    expect(result.current.lines[0].picks).toEqual({ extras: ["ovo"] });
    act(() => result.current.add("  ", {}, 1, ""));
    expect(result.current.count).toBe(2);
  });

  it("mensagem recalcula subtotal e taxa suja vira a combinar", () => {
    const resolved = resolveLine(MENU, { ...line, qty: 2 });
    if (!resolved) throw new Error("linha nao resolveu");
    const base = {
      placeName: "Lugar",
      lines: [resolved],
      mode: "entrega" as const,
      subtotalCents: 1,
      feeKnown: true,
      customer: { name: "Ana", address: "Rua A", reference: "", payment: "Pix", changeFor: "", note: "" },
    };
    const ok = buildOrderText({ ...base, feeCents: 500 });
    expect(ok).toMatch(/Subtotal: R\$\s40,00/);
    expect(ok).toMatch(/\*Total: R\$\s45,00\*/);
    for (const feeCents of [-500, Number.NaN, Number.POSITIVE_INFINITY]) {
      const texto = buildOrderText({ ...base, feeCents });
      expect(texto).toContain("Taxa de entrega: a combinar");
      expect(texto).not.toContain("*Total:");
    }
  });

  it("troco absurdo e recusado", () => {
    expect(parseChangeForCents("999999999999")).toBeNull();
  });
});

describe("piso de taxa e preco na tela (onda 209)", () => {
  it("taxa suja vira a combinar, taxa valida arredonda", () => {
    expect(safeFeeCents(null)).toBeNull();
    expect(safeFeeCents(undefined)).toBeNull();
    expect(safeFeeCents(-500)).toBeNull();
    expect(safeFeeCents(Number.NaN)).toBeNull();
    expect(safeFeeCents(Number.POSITIVE_INFINITY)).toBeNull();
    expect(safeFeeCents(0)).toBe(0);
    expect(safeFeeCents(499.6)).toBe(500);
  });

  it("minimo so vale finito e positivo", () => {
    expect(safeMinOrderCents(undefined)).toBeNull();
    expect(safeMinOrderCents(0)).toBeNull();
    expect(safeMinOrderCents(-2000)).toBeNull();
    expect(safeMinOrderCents(Number.NaN)).toBeNull();
    expect(safeMinOrderCents(2000)).toBe(2000);
  });

  it("preco de tela e unitario da folha seguem a regra da sacola", () => {
    const item = MENU.sections[0].items[0];
    expect(safePriceCents(-1)).toBeNull();
    expect(safePriceCents(Number.NaN)).toBeNull();
    // Preco 0 nao e vendavel no portal, igual a ponte do motor (O13/O15):
    // vira "Preco a confirmar", nao item gratis no pedido.
    expect(safePriceCents(0)).toBeNull();
    expect(itemUnitCents({ ...MENU.sections[0].items[0], priceCents: 0 }, {})).toBeNull();
    expect(itemUnitCents(item, {})).toBe(2000);
    expect(itemUnitCents(item, { extras: ["ovo"] })).toBe(2300);
    expect(itemUnitCents({ ...item, priceCents: -500 }, {})).toBeNull();
    expect(itemUnitCents(item, { extras: ["sumiu"] })).toBeNull();
    // Folha segue a sacola: repetida nao cobra duas vezes, grupo removido
    // nao e ignorado em silencio (onda 14).
    expect(itemUnitCents(item, { extras: ["ovo", "ovo"] })).toBeNull();
    expect(itemUnitCents(item, { antigo: ["x"] })).toBeNull();
    expect(itemUnitCents(item, { antigo: [] })).toBe(2000);
    const desconto = { ...item, groups: [{ id: "extras", title: "Extras", min: 0, max: 2, options: [{ id: "ovo", name: "Ovo", priceCents: -3000 }] }] };
    expect(itemUnitCents(desconto, { extras: ["ovo"] })).toBe(0);
    const sujo = { ...item, groups: [{ id: "extras", title: "Extras", min: 0, max: 2, options: [{ id: "ovo", name: "Ovo", priceCents: Number.NaN }] }] };
    expect(itemUnitCents(sujo, { extras: ["ovo"] })).toBeNull();
  });

  it("popup bloqueado nao vira sucesso falso no WhatsApp", async () => {
    const copied: string[] = [];
    await expect(sendOrderMessage({
      href: "https://wa.me/5571999999999?text=pedido",
      text: "pedido",
      open: () => null,
      copy: async (value) => { copied.push(value); },
    })).resolves.toBe("copied");
    expect(copied).toEqual(["pedido"]);
    await expect(sendOrderMessage({
      href: "https://wa.me/5571999999999?text=pedido",
      text: "pedido",
      open: () => null,
      copy: async () => { throw new Error("sem clipboard"); },
    })).resolves.toBe("preview");
    await expect(sendOrderMessage({
      href: "https://wa.me/5571999999999?text=pedido",
      text: "pedido",
      open: () => ({}),
      copy: async () => { throw new Error("nao deveria copiar"); },
    })).resolves.toBe("whatsapp");
  });
});
