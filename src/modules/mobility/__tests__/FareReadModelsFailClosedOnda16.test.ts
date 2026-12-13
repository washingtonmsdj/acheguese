import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

// Pagamentos onda 16: os read models que só selecionavam colunas
// (snapshot de busca, conversas, info básica e vínculo pedido<->entrega)
// devolviam final_price/suggested_price crus — negativo/NaN/>2 casas
// chegava a quem exibe/soma, e o OrderService ainda validava com regra
// própria mais fraca (aceitava >2 casas). Fronteira normaliza pelo
// SSOT fareMoney: inválido vira null (ausência), nunca valor.
describe("fare de read models fail-closed (onda 16)", () => {
  it("mobility.ride-read-queries normaliza snapshot, conversas e info básica", () => {
    const src = read("src/core/mobility/services/mobility.ride-read-queries.ts");
    expect(src).toContain("final_price: parseFareMoney(row.final_price)");
    expect(src).toContain("suggested_price: parseFareMoney(row.suggested_price)");
    expect(src).toContain("suggested_price: parseFareMoney(data.suggested_price)");
    expect(src).not.toContain("return data ?? [];");
    expect(src).not.toContain("return data;\n  } catch");
  });

  it("OrderDeliveryLinkReadService normaliza fare nas 3 leituras", () => {
    const src = read(
      "src/core/mobility/delivery/services/OrderDeliveryLinkReadService.ts",
    );
    expect(src).toContain("final_price: parseFareMoney(row.final_price)");
    expect(src).toContain("suggested_price: parseFareMoney(row.suggested_price)");
    expect(src).not.toContain("return data ?? null;");
  });

  it("OrderService usa o SSOT fareMoney, sem validador próprio fraco", () => {
    const src = read("src/modules/business/gastronomy/services/OrderService.ts");
    expect(src).toContain("parseFareMoney(ride?.final_price)");
    expect(src).toContain("parseFareMoney(ride?.suggested_price)");
    expect(src).not.toContain("validRidePrice");
  });
});
