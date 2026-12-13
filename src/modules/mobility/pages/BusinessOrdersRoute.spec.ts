import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const currentDir = resolve(fileURLToPath(import.meta.url), "..");
const repoRoot = resolve(currentDir, "../../../..");

function readProjectFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

describe("rota de pedidos da empresa (onda entregas-5)", () => {
  it("CentralRoutes registra 'pedidos' sob o gate do modulo mobility", () => {
    const source = readProjectFile("src/app/routes/sections/CentralRoutes.tsx");
    expect(source).toContain('isProductModuleEnabled("mobility")');
    expect(source).toContain('path="pedidos"');
    expect(source).toContain("P.BusinessOrdersScreen");
    // A rota fica dentro do shell da empresa (mesmo bloco das demais telas).
    expect(source.indexOf('path="pedidos"')).toBeGreaterThan(
      source.indexOf("BusinessDashboardShellPage"),
    );
  });

  it("lazy import da pagina existe no boundary ativo da Central", () => {
    const source = readProjectFile("src/app/routes/activeCentralLazyImports.ts");
    expect(source).toContain("BusinessOrdersScreen");
    expect(source).toContain("@/modules/mobility/pages/BusinessOrdersScreen");
  });

  it("navegacao da empresa ganha o item Pedidos com dono mobility", () => {
    const source = readProjectFile(
      "src/modules/business/dashboard/businessManagementNavigation.ts",
    );
    expect(source).toContain('id: "pedidos"');
    expect(source).toContain('owner: "mobility"');
    expect(source).toContain('routePath: "pedidos"');
    expect(source).toContain("businessManagementRoutes.pedidos");
  });

  it("builder de rota e rotulo de secao conhecem 'pedidos'", () => {
    const source = readProjectFile(
      "src/core/business/utils/businessManagementRoutes.ts",
    );
    expect(source).toContain("pedidos: (businessId: string)");
    expect(source).toContain("/pedidos`");
    expect(source).toContain('"Pedidos da empresa"');
  });

  it("escopo da Central filtra o item pelo lifecycle do dono", () => {
    const source = readProjectFile(
      "src/app/config/businessManagementSurfaceScope.ts",
    );
    expect(source).toContain("isProductModuleEnabled(item.owner)");
  });
});
