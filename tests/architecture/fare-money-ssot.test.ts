import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * fareMoney e o SSOT de dinheiro de corrida/pedido na leitura.
 * Copias locais mais fracas (finito + >= 0) aceitavam >2 casas e
 * recusavam DECIMAL string; exibicao com `?? 0` fingia R$ 0,00
 * onde nao havia preco provado.
 */
const read = (path: string) => readFileSync(path, "utf8");

const FORMER_COPIES = [
  "src/core/mobility/delivery/services/OrderDeliveryLinkService.ts",
  "src/core/mobility/delivery/services/orderDeliveryTrackingView.ts",
  "src/core/mobility/delivery/services/businessOrderView.ts",
];

describe("fareMoney SSOT", () => {
  it("copias fracas nao voltam: os tres sitios usam parseFareMoney", () => {
    for (const path of FORMER_COPIES) {
      const source = read(path);
      expect(source).toMatch(/parseFareMoney\s*\(/);
      expect(source).not.toMatch(/function\s+(validPrice|sanitizeMoney)\s*\(/);
      expect(source).not.toMatch(/const\s+validRidePrice\s*=/);
    }
  });

  it("exibicao nao finge zero: ausencia vira Sem valor", () => {
    const rides = read(
      "src/core/mobility/components/driver/DriverRidesList.tsx",
    );
    expect(rides).toMatch(/resolveFareAmountOrNull\s*\(/);
    expect(rides).toContain("Sem valor");

    const queries = read("src/core/admin/services/admin.queries.ts");
    expect(queries).not.toMatch(/current_price:[\s\S]{0,120}\?\?\s*0/);

    const types = read("src/core/admin/services/types.ts");
    expect(types).toMatch(/current_price:\s*number\s*\|\s*null/);
  });

  it("nucleo soma em centavos inteiros com teto seguro", () => {
    const core = read("src/core/mobility/services/fareMoney.ts");
    expect(core).toMatch(/parseFareMoneyCents\s*\(/);
    expect(core).toContain("Number.isSafeInteger");
  });
});
