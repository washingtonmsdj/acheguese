import { describe, expect, it } from "vitest";
import {
  buildIndex,
  collectSourceFiles,
  extractSpecifiers,
  moduleKey,
  parseArgs,
  parseNameStatusZ,
  parsePorcelainZ,
  resolveSpecifier,
  selectImpacted,
  transitiveTestImporters,
} from "../select-impacted-tests.mjs";

const TEST_FILES = [
  "src/core/auth/__tests__/AuthService.spec.ts",
  "src/core/auth/__tests__/session.spec.ts",
  "src/modules/business/__tests__/menu.spec.ts",
  "tests/architecture/auth-boundary.test.ts",
  "tests/e2e/login.spec.ts",
  "tests/scripts/tooling.test.ts",
  "tests/security/rls.test.ts",
];

const CONTENTS = {
  "src/core/auth/__tests__/AuthService.spec.ts":
    'import { AuthService } from "@/core/auth/AuthService";',
  "src/core/auth/__tests__/session.spec.ts": 'vi.mock("../sessionStore");',
  "src/modules/business/__tests__/menu.spec.ts":
    'import { menu } from "../menu"; import { HomePage } from "@/app/pages/HomePage";',
  "tests/architecture/auth-boundary.test.ts":
    'const src = readFileSync("src/core/auth/AuthService.ts", "utf8");',
  "tests/e2e/login.spec.ts": 'import { test } from "@playwright/test";',
  "tests/scripts/tooling.test.ts": "",
  "tests/security/rls.test.ts": "",
};

const SOURCE_FILES = ["src/app/pages/HomePage.tsx", "src/app/pages/Directory.tsx"];
const SOURCE_CONTENTS = {
  "src/app/pages/HomePage.tsx": 'import { Directory } from "./Directory";',
  "src/app/pages/Directory.tsx": "export const Directory = () => null;",
};
const ALL_CONTENTS = { ...CONTENTS, ...SOURCE_CONTENTS };
const index = buildIndex(TEST_FILES, SOURCE_FILES, (f) => ALL_CONTENTS[f] ?? "");

describe("select-impacted-tests", () => {
  it("resolve alias @/ e relativo para a mesma chave de módulo", () => {
    expect(resolveSpecifier("@/core/auth/AuthService", "tests/x.test.ts")).toBe(
      "src/core/auth/AuthService",
    );
    expect(resolveSpecifier("../sessionStore", "src/core/auth/__tests__/a.spec.ts")).toBe(
      "src/core/auth/sessionStore",
    );
    expect(resolveSpecifier("react", "src/a.ts")).toBeNull();
    expect(moduleKey("src/core/auth/index.ts")).toBe("src/core/auth");
  });

  it("extrai specifiers de import, dinâmico, vi.mock e side-effect", () => {
    const specs = extractSpecifiers(
      'import a from "./a"; const b = await import("./b"); vi.mock("./c"); import "./setup";',
    );
    expect(specs).toEqual(["./a", "./b", "./c", "./setup"]);
  });

  it("código alterado seleciona importador + guard que cita o caminho", () => {
    const result = selectImpacted(["src/core/auth/AuthService.ts"], TEST_FILES, index);
    expect(result.mode).toBe("targeted");
    expect(result.vitest).toContain("src/core/auth/__tests__/AuthService.spec.ts");
    expect(result.vitest).toContain("tests/architecture/auth-boundary.test.ts");
    expect(result.vitest).not.toContain("src/modules/business/__tests__/menu.spec.ts");
  });

  it("impacto transitivo: teste -> página -> componente alterado", () => {
    const result = selectImpacted(["src/app/pages/Directory.tsx"], TEST_FILES, index);
    expect(result.mode).toBe("targeted");
    expect(result.vitest).toContain("src/modules/business/__tests__/menu.spec.ts");
  });

  it("arquivo global escala para suíte completa (fail-closed)", () => {
    for (const global of [
      "package.json",
      "vitest.config.ts",
      "tests/setup.ts",
      ".github/workflows/ssot-tests.yml",
      "vercel.json",
      "supabase/config.toml",
      ".env.production",
      "tailwind.config.ts",
    ]) {
      expect(selectImpacted([global], TEST_FILES, index).mode).toBe("full");
    }
  });

  it("migração seleciona security + architecture", () => {
    const result = selectImpacted(
      ["supabase/migrations/20261214000000_x.sql"],
      TEST_FILES,
      index,
    );
    expect(result.vitest).toContain("tests/security/rls.test.ts");
    expect(result.vitest).toContain("tests/architecture/auth-boundary.test.ts");
  });

  it("doc sem citação não seleciona teste e sugere validador de links", () => {
    const result = selectImpacted(["docs/README.md"], TEST_FILES, index);
    expect(result.mode).toBe("none");
    expect(result.notes.join(" ")).toContain("validate:docs-live-links");
  });

  it("doc citado por guard seleciona o guard (não fecha em nenhum)", () => {
    const files = ["tests/architecture/docs-normativos.test.ts", "tests/security/rls.test.ts"];
    const idx = buildIndex(files, [], (f) =>
      f.includes("docs-normativos")
        ? 'readFileSync("docs/NORMATIVO.md", "utf8")'
        : "",
    );
    const result = selectImpacted(["docs/NORMATIVO.md"], files, idx);
    expect(result.mode).toBe("targeted");
    expect(result.vitest).toEqual(["tests/architecture/docs-normativos.test.ts"]);
  });

  it("caminho desconhecido sem citação escala para suíte completa, nunca none", () => {
    for (const unknown of ["public/hero.png", "api/webhook.ts", ".gitignore"]) {
      const result = selectImpacted([unknown], TEST_FILES, index);
      expect(result.mode).toBe("full");
      expect(result.warnings.join(" ")).toContain("fail-closed");
    }
  });

  it("asset público citado por basename seleciona quem cita", () => {
    const files = ["tests/regression/hero.test.ts", "tests/security/rls.test.ts"];
    const idx = buildIndex(files, [], (f) =>
      f.includes("hero") ? 'expect(html).toContain("barra.jpg")' : "",
    );
    const result = selectImpacted(["public/territory/heroes/barra.jpg"], files, idx);
    expect(result.mode).toBe("targeted");
    expect(result.vitest).toEqual(["tests/regression/hero.test.ts"]);
  });

  it("Edge _shared soma scripts+security mesmo com citação direta", () => {
    const files = [
      "tests/architecture/edge-boundary.test.ts",
      "tests/scripts/tooling.test.ts",
      "tests/security/rls.test.ts",
      "src/modules/business/__tests__/menu.spec.ts",
      "src/modules/other/__tests__/a.spec.ts",
      "src/modules/other/__tests__/b.spec.ts",
    ];
    const sources = ["supabase/functions/mobility-rpc/index.ts"];
    const contents = {
      "supabase/functions/mobility-rpc/index.ts":
        'import { requireAuth } from "../_shared/security.ts";',
      "tests/architecture/edge-boundary.test.ts":
        'readFileSync("supabase/functions/_shared/security.ts", "utf8")',
    };
    const idx = buildIndex(files, sources, (f) => contents[f] ?? "");
    const result = selectImpacted(["supabase/functions/_shared/security.ts"], files, idx);
    expect(result.mode).toBe("targeted");
    expect(result.vitest).toContain("tests/architecture/edge-boundary.test.ts");
    expect(result.vitest).toContain("tests/scripts/tooling.test.ts");
    expect(result.vitest).toContain("tests/security/rls.test.ts");
    expect(result.vitest).not.toContain("src/modules/business/__tests__/menu.spec.ts");
  });

  it("grafo de fontes cobre supabase/functions (Edge no índice)", () => {
    expect(
      collectSourceFiles().some((f) => f.startsWith("supabase/functions/_shared/")),
    ).toBe(true);
  });

  it("cadeia além do teto de saltos avisa truncamento e escala", () => {
    const depth = 12;
    const sources = Array.from({ length: depth }, (_, i) => `src/chain/a${i}.ts`);
    const files = ["src/chain/__tests__/top.spec.ts", "tests/security/rls.test.ts"];
    const contents = {};
    sources.forEach((f, i) => {
      contents[f] = i === 0 ? "export const a0 = 1;" : `import "./a${i - 1}";`;
    });
    contents[files[0]] = `import "../a${depth - 1}";`;
    const idx = buildIndex(files, sources, (f) => contents[f] ?? "");
    const direct = transitiveTestImporters("src/chain/a0.ts", idx, new Set(files), 4);
    expect(direct.truncated).toBe(true);
    const result = selectImpacted(["src/chain/a0.ts"], files, idx);
    expect(result.mode).toBe("full");
    expect(result.warnings.join(" ")).toContain("truncado");
  });

  it("teste alterado seleciona a si mesmo; e2e vai para o balde e2e declarado", () => {
    const result = selectImpacted(["tests/e2e/login.spec.ts"], TEST_FILES, index);
    expect(result.e2e).toEqual(["tests/e2e/login.spec.ts"]);
    expect(result.vitest).toEqual([]);
    expect(result.notes.join(" ")).toContain("não são executados");
  });

  it("parseArgs recusa flag desconhecida e --files/--base sem valor", () => {
    expect(() => parseArgs(["--files"])).toThrow("exige um valor");
    expect(() => parseArgs(["--base", "--run"])).toThrow("exige um valor");
    expect(() => parseArgs(["--desconhecida"])).toThrow("Flag desconhecida");
    expect(parseArgs(["--files", "a.ts,b.ts"]).files).toEqual(["a.ts", "b.ts"]);
  });

  it("porcelain -z preserva espaço e rename/copy mantém origem E destino", () => {
    const stdout = " M src/com espaço.ts\0R  src/novo.ts\0src/velho.ts\0?? novo arquivo.md\0";
    expect(parsePorcelainZ(stdout)).toEqual([
      "src/com espaço.ts",
      "src/novo.ts",
      "src/velho.ts",
      "novo arquivo.md",
    ]);
    expect(parsePorcelainZ("C  docs/copia.md\0src/core/auth/AuthService.ts\0")).toEqual([
      "docs/copia.md",
      "src/core/auth/AuthService.ts",
    ]);
    expect(() => parsePorcelainZ("R  docs/x.md\0")).toThrow("sem origem");
  });

  it("name-status -z: rename/copy mantém origem E destino; malformado lança", () => {
    const stdout =
      "R100\0src/core/auth/AuthService.ts\0docs/AuthService.md\0" +
      "C75\0src/core/auth/sessionStore.ts\0docs/sessionStore.md\0" +
      "M\0src/com espaço.ts\0D\0src/apagado.ts\0";
    expect(parseNameStatusZ(stdout)).toEqual([
      "src/core/auth/AuthService.ts",
      "docs/AuthService.md",
      "src/core/auth/sessionStore.ts",
      "docs/sessionStore.md",
      "src/com espaço.ts",
      "src/apagado.ts",
    ]);
    expect(parseNameStatusZ("")).toEqual([]);
    expect(() => parseNameStatusZ("R100\0src/x.ts\0")).toThrow("sem destino");
    expect(() => parseNameStatusZ("M\0")).toThrow("sem caminho");
    expect(() => parseNameStatusZ("src/x.ts\0")).toThrow("malformado");
  });

  it("rename de código para docs/*.md não fecha em nenhum teste", () => {
    // Antes: só o destino (docs/*.md) chegava à seleção -> mode "none".
    const changed = parseNameStatusZ(
      "R100\0src/core/auth/AuthService.ts\0docs/AuthService.md\0",
    );
    const result = selectImpacted(changed, TEST_FILES, index);
    expect(result.mode).toBe("targeted");
    expect(result.vitest).toContain("src/core/auth/__tests__/AuthService.spec.ts");
    expect(result.vitest).toContain("tests/architecture/auth-boundary.test.ts");
    const dirty = parsePorcelainZ("R  docs/AuthService.md\0src/core/auth/AuthService.ts\0");
    expect(selectImpacted(dirty, TEST_FILES, index).mode).toBe("targeted");
  });

  it("src sem importador cai para testes do módulo dono, com aviso", () => {
    const result = selectImpacted(["src/core/auth/novoArquivo.ts"], TEST_FILES, index);
    expect(result.mode).toBe("targeted");
    expect(result.vitest).toContain("src/core/auth/__tests__/session.spec.ts");
    expect(result.warnings.join(" ")).toContain("módulo dono");
  });
});
