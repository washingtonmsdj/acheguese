import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  collectTaxonomyViolations,
  findLegacyModuleImports,
  findLegacyModuleReferences,
  hasCommunityExperienceTableAccess,
  hasCoreToModuleDependency,
  hasFavoritesServicesBarrelImport,
} from "../../tools/architecture/validate-project-taxonomy";

const CORE_FILE = "src/core/business/services/ExampleService.ts";

describe("validate-project-taxonomy: core -> modules em qualquer grafia", () => {
  it.each([
    'import { x } from "@/modules/business";',
    'import "@/modules/business";',
    'const m = await import("@/modules/business");',
    "const m = await import(`@/modules/business`);",
    "const m = await import(`@/modules/${name}`);",
    'const m = await import("@/mod" + "ules/business");',
    'import { x } from "../../../modules/business";',
    'export * as ns from "@/modules/business";',
    'export { x } from "@/modules/business";',
    'import { x } from"@/modules/business";',
    'import { x } from /* comentario */ "@/modules/business";',
    'const m = require("@/modules/business");',
    'import m = require("@/modules/business");',
    'import { x } from "@/modules";',
    'import { x } from "@/modules/business/index.ts";',
  ])("detecta dependencia invertida: %s", (source) => {
    expect(hasCoreToModuleDependency(source, CORE_FILE)).toBe(true);
  });

  it.each([
    'import { x } from "@/core/business";',
    'import { x } from "../sibling";',
    'import { x } from "@/modulesx/business";',
    'import React from "react";',
    '// exemplo proibido: import { x } from "@/modules/business";',
    '/* import "@/modules/business"; */\nexport const y = 1;',
    'export const label = "from \\"@/modules/business\\"";',
  ])("nao flagra falso positivo: %s", (source) => {
    expect(hasCoreToModuleDependency(source, CORE_FILE)).toBe(false);
  });
});

describe("validate-project-taxonomy: tabelas de Comunidade Local", () => {
  it.each([
    'supabase.from("territory_communities").select("*")',
    "supabase.from('community_memberships').select('*')",
    "supabase.from(`community_entity_links`).select('*')",
    'supabase.from ("territory_communities")',
    'supabase.from/*c*/("territory_communities")',
    'supabase.from<Row>("territory_communities")',
    'supabase.from("territory_" + "communities")',
    'supabase.from("public.territory_communities")',
    'supabase["from"]("territory_communities")',
    'supabase.schema("public").from("community_memberships")',
  ])("detecta acesso direto fora do SSOT: %s", (source) => {
    expect(hasCommunityExperienceTableAccess(source)).toBe(true);
  });

  it.each([
    'supabase.from("businesses").select("*")',
    'supabase.from("territory_communities_archive").select("*")',
    'supabase.from(tableName).select("*")',
    '// supabase.from("territory_communities") era o jeito antigo',
  ])("nao flagra falso positivo: %s", (source) => {
    expect(hasCommunityExperienceTableAccess(source)).toBe(false);
  });
});

describe("validate-project-taxonomy: barrel de favoritos", () => {
  it.each([
    'import { x } from "@/core/favorites/services";',
    'import { x } from "@/core/favorites/services/index";',
    'import { x } from "@/core/favorites/services/index.ts";',
    'import { x } from "@/core/favorites/services/";',
    'export * from "./services";',
    'const m = await import("@/core/favorites/services");',
    'import "@/core/favorites/services";',
  ])("detecta import do barrel: %s", (source) => {
    expect(
      hasFavoritesServicesBarrelImport(source, "src/core/favorites/index.ts"),
    ).toBe(true);
  });

  it.each([
    'import { x } from "@/core/favorites/services/favorites.queries";',
    'import { x } from "./services/favorites.mutations";',
    'import { x } from "./services/BusinessFavoriteStore";',
  ])("aceita folha canonica: %s", (source) => {
    expect(
      hasFavoritesServicesBarrelImport(source, "src/core/favorites/index.ts"),
    ).toBe(false);
  });
});

describe("validate-project-taxonomy: referencias legadas", () => {
  it("detecta alias, windows e community com fronteira", () => {
    expect(
      findLegacyModuleReferences('const p = "@/modules/gastronomy/page";'),
    ).toEqual(["gastronomy"]);
    expect(
      findLegacyModuleReferences(String.raw`const p = "src\modules\vagas";`),
    ).toEqual(["vagas"]);
    expect(
      findLegacyModuleReferences('const p = "src/modules/community/page";'),
    ).toEqual(["community"]);
  });

  it("nao flagra canonicos com prefixo igual", () => {
    expect(
      findLegacyModuleReferences(
        'import { x } from "@/modules/community-feed";',
      ),
    ).toEqual([]);
    expect(
      findLegacyModuleReferences(
        'const p = "src/modules/business/gastronomy";',
      ),
    ).toEqual([]);
  });

  it("detecta import relativo para raiz legada", () => {
    expect(
      findLegacyModuleImports(
        'import { x } from "../../modules/gastronomy/page";',
        "src/app/pages/ExamplePage.tsx",
      ),
    ).toEqual(["gastronomy"]);
    expect(
      findLegacyModuleImports(
        'import { x } from "@/modules/community-groups";',
        "src/app/pages/ExamplePage.tsx",
      ),
    ).toEqual([]);
  });
});

describe("validate-project-taxonomy: estrutura fail-closed", () => {
  it("nomeia arquivo legado, symlink legado, facade vazia e dependencia invertida", () => {
    const root = mkdtempSync(join(tmpdir(), "acheguese-taxonomy-"));
    try {
      mkdirSync(join(root, "src/modules/business"), { recursive: true });
      mkdirSync(join(root, "src/core/business"), { recursive: true });
      writeFileSync(join(root, "src/modules/gastronomy.ts"), "export {};\n");
      writeFileSync(
        join(root, "src/modules/business/index.ts"),
        "// facade\n export{} \n",
      );
      writeFileSync(
        join(root, "src/core/business/service.ts"),
        'import "../../modules/business";\n',
      );
      symlinkSync(
        join(root, "src/core/business"),
        join(root, "src/modules/vagas"),
        "dir",
      );

      const violations = collectTaxonomyViolations(root).join("\n");
      expect(violations).toContain(
        'Alias/arquivo legado proibido ainda presente em src/modules: "gastronomy.ts"',
      );
      expect(violations).toContain(
        'Modulo de topo fora do SSOT em src/modules: "vagas"',
      );
      expect(violations).toContain(
        "Facade vazia de modulo proibida: src/modules/business/index.ts",
      );
      expect(violations).toContain(
        "Dependencia invertida detectada em src/core/business/service.ts",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("arvore real sem violacao (sem falso positivo)", () => {
    expect(collectTaxonomyViolations()).toEqual([]);
  }, 120_000);
});
