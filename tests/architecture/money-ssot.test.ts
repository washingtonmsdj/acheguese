import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Dinheiro SSOT: formatação de moeda mora só em
 * src/shared/utils/currency.ts. Duplicar Intl currency ou montar
 * "R$ ${valor.toFixed(2)}" na mão (ponto decimal, sem milhar,
 * NaN exibido como verdade) reprova aqui — migrar para
 * formatBrl/formatBrlNoCents/formatCurrencyFromCents.
 */
const ROOT = process.cwd();
const SSOT = "src/shared/utils/currency.ts";
// Texto digitado pelo usuário na nota de troco, não formatação de número.
const MANUAL_ALLOWLIST = new Set([
  "src/modules/business/gastronomy/checkout/checkoutRules.ts",
]);
// Arredondamento que não é dinheiro (rating/horas/CTR/distância/%),
// parser de entrada (lane própria) e o SSOT de fare (centavos dele).
const ROUNDING_ALLOWLIST = new Set([
  "src/core/admin/services/admin.queries.ts",
  "src/core/work-opportunities/services/WorkOpportunitiesService.ts",
  "src/core/banners/services/BannerService.ts",
  "src/integrations/maps/services/HaversineGeospatialPort.ts",
  "src/modules/business/gastronomy/checkout/checkoutRules.ts",
  "src/modules/classifieds/jobs/pages/publicarVaga.shared.ts",
  "src/core/mobility/services/fareMoney.ts",
]);

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const relative = `${dir}/${entry.name}`;
      if (entry.isDirectory()) return sourceFiles(relative);
      if (!/\.(ts|tsx)$/.test(entry.name)) return [];
      if (/\.(spec|test)\.(ts|tsx)$/.test(entry.name)) return [];
      if (relative.includes("/__tests__/")) return [];
      return [relative];
    },
  );
}

describe("money SSOT", () => {
  it("nenhum formatador de moeda fora do SSOT compartilhado", () => {
    const offenders = sourceFiles("src").filter((file) => {
      if (file === SSOT) return false;
      const text = fs.readFileSync(path.join(ROOT, file), "utf8");
      return /style:\s*["']currency["']/.test(text);
    });
    expect(offenders).toEqual([]);
  });

  it("nenhum R$ montado na mão com toFixed/interpolação de número", () => {
    const offenders = sourceFiles("src").filter((file) => {
      if (file === SSOT || MANUAL_ALLOWLIST.has(file)) return false;
      const text = fs.readFileSync(path.join(ROOT, file), "utf8");
      return /R\$\s*\$\{/.test(text);
    });
    expect(offenders).toEqual([]);
  });

  it("nenhum arredondamento monetário local fora do SSOT", () => {
    // Number(x.toFixed(2)) e Math.round(x * 100) de dinheiro moram em
    // roundBrlAmount/brlAmountToCents; cópia local volta a divergir
    // (NaN, -0, >2 casas em silêncio) sem ninguém ver.
    const offenders = sourceFiles("src").filter((file) => {
      if (file === SSOT || ROUNDING_ALLOWLIST.has(file)) return false;
      const text = fs.readFileSync(path.join(ROOT, file), "utf8");
      return (
        /Number\(.*\.toFixed\(2\)\)/.test(text) ||
        /Math\.round\([^)]*\*\s*100\)/.test(text)
      );
    });
    expect(offenders).toEqual([]);
  });

  it("arredondamento de gastronomia e delivery delega ao SSOT", () => {
    const gastronomy = fs.readFileSync(
      path.join(ROOT, "src/modules/business/gastronomy/utils/currency.ts"),
      "utf8",
    );
    const delivery = fs.readFileSync(
      path.join(ROOT, "src/core/mobility/delivery/order/money.ts"),
      "utf8",
    );
    expect(gastronomy).toContain("roundBrlAmount");
    expect(gastronomy).not.toContain("toFixed(2)");
    expect(delivery).toContain("roundBrlAmount");
    expect(delivery).not.toContain("toFixed(2)");
  });
});
