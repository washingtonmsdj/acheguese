import { describe, expect, it } from "vitest";
import {
  parseMenuPrice,
  parsePriceAdjustment,
  isValidMenuPrice,
  isValidPriceAdjustment,
} from "../menuMoney";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("menuMoney fail-closed (onda 25)", () => {
  it("aceita preco valido numero e string DECIMAL", () => {
    expect(parseMenuPrice(10.5)).toBe(10.5);
    expect(parseMenuPrice("20.50")).toBe(20.5);
    expect(parseMenuPrice(0)).toBe(0);
  });

  it("recusa preco negativo, NaN, infinito e >2 casas", () => {
    expect(parseMenuPrice(-1)).toBeNull();
    expect(parseMenuPrice(Number.NaN)).toBeNull();
    expect(parseMenuPrice(Number.POSITIVE_INFINITY)).toBeNull();
    expect(parseMenuPrice(10.999)).toBeNull();
    expect(parseMenuPrice("abc")).toBeNull();
    expect(parseMenuPrice(null)).toBeNull();
    expect(isValidMenuPrice(-0.01)).toBe(false);
    expect(isValidMenuPrice(12.34)).toBe(true);
  });

  it("ajuste de variacao aceita negativo (desconto) mas recusa NaN e >2 casas", () => {
    expect(parsePriceAdjustment(-5)).toBe(-5);
    expect(parsePriceAdjustment("-5.25")).toBe(-5.25);
    expect(parsePriceAdjustment(5)).toBe(5);
    expect(parsePriceAdjustment(Number.NaN)).toBeNull();
    expect(parsePriceAdjustment(1.005)).toBeNull();
    expect(parsePriceAdjustment("x")).toBeNull();
    expect(isValidPriceAdjustment(-10)).toBe(true);
  });

  it("MenuService usa o SSOT na leitura e recusa escrita invalida", () => {
    const source = readFileSync(
      resolve(__dirname, "../MenuService.ts"),
      "utf8",
    );
    expect(source).toContain("from './menuMoney'");
    expect(source).not.toContain(
      "price: Number(row.price ?? row.base_price ?? 0)",
    );
    expect(source).toContain(
      "parseMenuPrice(row.price) ?? parseMenuPrice(row.base_price) ?? 0",
    );
    // createItem + createAddon + updateItem validam preco; variacao
    // valida o ajuste -- sempre antes do insert/update.
    expect(source.match(/isValidMenuPrice\(input\.price\)/g)).toHaveLength(3);
    expect(source.match(/isValidPriceAdjustment\(input\.price_adjustment\)/g)).toHaveLength(1);
    expect(source).toContain("mapMenuVariation(asRecord(data))");
    expect(source).toContain("mapMenuAddon(asRecord(data))");
  });
});
