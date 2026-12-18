import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Onda299A: `createProduct` era uma segunda via de escrita do catálogo sem
// nenhum consumidor vivo (residual nomeado na 292A) e sem as validações do
// caminho real do gestor (`businessCatalogService.save`: nome, preço finito
// >= 0, escopo do dono). Sem legado/SSOT: a escrita do catálogo é só o
// serviço do gestor; este guard impede a ressurreição silenciosa da facade.
const FACADE_FILES = [
  "src/core/business/services/business.mutations.ts",
  "src/core/business/services/BusinessService.ts",
  "src/core/business/services/index.ts",
  "src/core/business/types/index.ts",
  "src/modules/business/index.ts",
];

describe("catálogo: facade morta createProduct removida (onda299a)", () => {
  it("nenhum arquivo da facade expõe createProduct/CreateProductInput", () => {
    for (const file of FACADE_FILES) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toContain("createProduct");
      expect(source, file).not.toContain("CreateProductInput");
    }
  });

  it("escrita viva do catálogo continua no serviço do gestor", () => {
    const service = readFileSync(
      "src/core/business/services/businessCatalogService.ts",
      "utf8",
    );
    expect(service).toContain("export const businessCatalogService");
    expect(service).toContain("save");
  });
});
