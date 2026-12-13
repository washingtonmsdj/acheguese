import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

// Pagamentos onda 17: varredura de dinheiro fora de mobility/gastronomia.
// A receita do admin somava `order.total` cru (negativo/NaN/>2 casas
// corrompia total_revenue), a receita de assinaturas aceitava
// price_cents NaN/negativo/fracionado via typeof === "number" (e ainda
// sombreava amount_cents válido) e o preço médio do menu admin aceitava
// base_price >2 casas/infinito. Fronteira fail-closed pelo SSOT
// fareMoney / centavos inteiros >= 0: inválido vira ausência na soma.
describe("receita admin fail-closed (onda 17)", () => {
  it("AdminService soma receita de pedidos pelo SSOT fareMoney", () => {
    const src = read("src/core/admin/services/AdminService.ts");
    expect(src).toContain("parseFareMoney(order.order_total) ?? 0");
    expect(src).not.toContain("sum + (order.total || 0)");
  });

  it("AdminSubscriptionsService só soma centavos inteiros >= 0", () => {
    const src = read("src/core/admin/services/AdminSubscriptionsService.ts");
    expect(src).toContain("validAmountCents(row.price_cents)");
    expect(src).toContain("validAmountCents(row.amount_cents)");
    expect(src).not.toContain('typeof row.price_cents === "number"');
  });

  it("AdminGastronomyService preço médio só com base_price válido", () => {
    const src = read("src/core/admin/services/AdminGastronomyService.ts");
    expect(src).toContain("parseFareMoney(item.base_price)");
    expect(src).not.toContain("item.base_price || 0");
  });
});
