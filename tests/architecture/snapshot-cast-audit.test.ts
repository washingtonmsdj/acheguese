import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry) && !/\.(test|spec)\./.test(entry)
      ? [path]
      : [];
  });
}

// Cast de snapshot = fronteira sem parser. Inventario exato: sitio novo
// reprova ate ser classificado aqui (parser, guard raso declarado ou
// construcao local), nunca entra em silencio.
const CAST_PATTERN =
  /as [A-Z]\w*Snapshot\b|snapshot as |snapshot\?\.institutional\.business as |as OrderItemRecord\["item_snapshot"\]|structured_item\.snapshot as /;

const CLASSIFIED: Record<string, { count: number; why: string }> = {
  // Snapshot ja guardado na origem; cast so estreita o tipo da pagina.
  "src/app/pages/EmpresaDetailLandingPage.tsx": {
    count: 1,
    why: "estreitamento pos-guard",
  },
  // Objeto construido localmente a partir de perfil tipado.
  "src/core/location/hooks/useUserTerritory.ts": {
    count: 1,
    why: "construcao local",
  },
  // driverData cru repassado como never: residual, parser e lane propria.
  "src/core/mobility/components/driver/DriverProfileLayout.tsx": {
    count: 3,
    why: "residual declarado",
  },
  // Resumo de carrinho local, campos opcionais lidos com ?. (sem escrita).
  "src/modules/business/gastronomy/checkout/checkoutRules.ts": {
    count: 1,
    why: "leitura opcional local",
  },
  // Perfil tipado do servico estreitado para o snapshot do alerta.
  "src/modules/mobility/components/driver/DriverSuspensionAlert.tsx": {
    count: 1,
    why: "estreitamento de perfil tipado",
  },
};

const PARSED_FILES = [
  "src/core/business/services/PublicSnapshotRpcService.ts",
  "src/core/billing/services/EntitlementResolver.ts",
  "src/core/community-feed/drafts/postDraft.ts",
  "src/core/work-opportunities/services/WorkOpportunityTrustService.ts",
  // parseOrderItem (order-snapshot-cast) eliminou o ultimo cast daqui.
  "src/core/mobility/delivery/services/OrderDeliverySSOTService.ts",
];

describe("snapshot cast audit", () => {
  it("inventario de casts de snapshot e exatamente o classificado", () => {
    const found: Record<string, number> = {};
    for (const file of sourceFiles(join(ROOT, "src"))) {
      const matches = readFileSync(file, "utf8")
        .split("\n")
        .filter(
          (line) =>
            CAST_PATTERN.test(line) &&
            // Escrita para Json e re-export de tipo nao sao leitura sem parser.
            !line.includes("as unknown as Json") &&
            !line.trimStart().startsWith("export type"),
        ).length;
      if (matches > 0) found[relative(ROOT, file)] = matches;
    }
    const expected = Object.fromEntries(
      Object.entries(CLASSIFIED).map(([file, entry]) => [file, entry.count]),
    );
    expect(found).toEqual(expected);
  });

  it("fronteiras parseadas nao voltam ao cast cru", () => {
    for (const file of PARSED_FILES) {
      const source = readFileSync(join(ROOT, file), "utf8");
      expect(source, file).not.toMatch(/as [A-Z]\w*Snapshot\b/);
      expect(source, file).not.toMatch(/JSON\.parse\([^)]*\) as /);
      expect(source, file).not.toMatch(/contract_snapshot as /);
    }
  });
});
