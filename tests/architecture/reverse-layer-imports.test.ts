import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  collectReverseLayerViolations,
  extractImportReferences,
} from "../../tools/architecture/validate-reverse-layer-imports.mjs";

const tempRoots: string[] = [];

function createRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "achegue-reverse-layer-"));
  tempRoots.push(root);
  // Gate fail-closed reprova camada sem arquivos (empty-scan): fixture
  // unitaria semeia um arquivo limpo por camada e cada caso adiciona o seu.
  for (const layer of ["app", "modules", "core", "shared", "integrations"]) {
    write(root, `src/${layer}/seed.ts`, "export const seed = true;\n");
  }
  return root;
}

function write(root: string, relativePath: string, content: string): void {
  const fullPath = path.join(root, relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, "utf8");
}

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) fs.rmSync(root, { recursive: true, force: true });
  }
});

describe("reverse-layer runtime import validator", () => {
  it("blocks shared runtime imports from core aliases", () => {
    const root = createRoot();
    write(root, "src/shared/config.ts", 'import { value } from "@/core/config";\n');

    expect(collectReverseLayerViolations(root)).toEqual([
      expect.objectContaining({
        file: "src/shared/config.ts",
        sourceLayer: "shared",
        targetLayer: "core",
        specifier: "@/core/config",
      }),
    ]);
  });

  it("blocks relative core imports that resolve into modules", () => {
    const root = createRoot();
    write(root, "src/modules/feature/index.ts", "export const feature = true;\n");
    write(root, "src/core/service.ts", 'import { feature } from "../modules/feature";\n');

    expect(collectReverseLayerViolations(root)).toEqual([
      expect.objectContaining({
        file: "src/core/service.ts",
        sourceLayer: "core",
        targetLayer: "modules",
        // Forma canônica: sem /index nem extensão, igual para toda grafia.
        resolvedTarget: "src/modules/feature",
      }),
    ]);
  });

  it("blocks dynamic integrations imports from core runtime", () => {
    const root = createRoot();
    write(root, "src/integrations/adapter.ts", 'export const load = () => import("@/core/runtime");\n');

    expect(collectReverseLayerViolations(root)).toEqual([
      expect.objectContaining({
        importKind: "dynamic-import",
        sourceLayer: "integrations",
        targetLayer: "core",
      }),
    ]);
  });

  it("allows type-only integrations contracts from core", () => {
    const root = createRoot();
    write(root, "src/integrations/adapter.ts", 'import type { Port } from "@/core/ports";\n');

    expect(collectReverseLayerViolations(root)).toEqual([]);
  });

  it("allows core runtime dependencies on integrations", () => {
    const root = createRoot();
    write(root, "src/core/service.ts", 'import { client } from "@/integrations/client";\n');

    expect(collectReverseLayerViolations(root)).toEqual([]);
  });

  it("allows only the canonical G2 app config owners from lower layers", () => {
    const root = createRoot();
    write(
      root,
      "src/core/service.ts",
      [
        'import { scope } from "@/app/config/launchScope";',
        'import { modules } from "@/app/config/modules";',
      ].join("\n"),
    );
    write(
      root,
      "src/modules/feature/service.ts",
      'import { scope } from "@/app/config/launchScope";\n',
    );

    expect(collectReverseLayerViolations(root)).toEqual([]);
  });

  it("keeps other modules runtime imports from app blocked", () => {
    const root = createRoot();
    write(root, "src/modules/feature/service.ts", 'import { shell } from "@/app/shell";\n');

    expect(collectReverseLayerViolations(root)).toEqual([
      expect.objectContaining({
        sourceLayer: "modules",
        targetLayer: "app",
        specifier: "@/app/shell",
      }),
    ]);
  });

  it("blocks reverse runtime re-exports and ignores comments", () => {
    const root = createRoot();
    write(
      root,
      "src/shared/index.ts",
      '// export { fake } from "@/core/fake";\nexport { real } from "@/core/real";\n',
    );

    const violations = collectReverseLayerViolations(root);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toEqual(
      expect.objectContaining({
        importKind: "export",
        specifier: "@/core/real",
      }),
    );
  });

  it("classifies type-only references separately", () => {
    expect(
      extractImportReferences(
        'import type { Port } from "@/core/port"; export type { Shape } from "@/core/shape";',
      ),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ specifier: "@/core/port", typeOnly: true }),
        expect.objectContaining({ specifier: "@/core/shape", typeOnly: true }),
      ]),
    );
  });

  // Onda 331B: a grafia não pode decidir o veredito. Cada caso abaixo
  // escapava do validador anterior (verde falso) e precisa flagrar
  // core -> app.
  it("blocks every spelling of a reverse runtime dependency", () => {
    const root = createRoot();
    const evasions: Record<string, string> = {
      require: 'const shell = require("@/app/shell");',
      importEquals: 'import shell = require("@/app/shell");',
      exportNamespace: 'export * as shell from "@/app/shell";',
      dynamicTemplate: "export const load = () => import(`@/app/shell`);",
      dynamicSecondArg: 'export const load = () => import("@/app/shell", { with: {} });',
      dynamicConcat: 'export const load = () => import("@/app/" + "shell");',
      dynamicVariable: 'const target = "@/app/shell"; export const load = () => import(target);',
      dynamicObject: 'const paths = { shell: "@/app/shell" }; export const load = () => import(paths.shell);',
      dynamicTemplateVariable:
        'const layer = "app"; export const load = () => import(`@/${layer}/shell`);',
      mock: 'vi.mock("@/app/shell");',
      unicodeEscape: 'import { shell } from "@/\\u0061pp/shell";',
      backslash: 'import { shell } from "@/app\\\\shell";',
      dotSegment: 'import { shell } from "@/./app/shell";',
      doubleSlash: 'import { shell } from "@//app/shell";',
      upperLayer: 'import { shell } from "@/APP/shell";',
      query: 'import { shell } from "@/app/shell?raw";',
      srcBare: 'import { shell } from "src/app/shell";',
      rootAbsolute: 'import { shell } from "/src/app/shell";',
      regexLineComment:
        'const pattern = /\\/\\//; export const load = () => import("@/app/shell");',
      regexBlockComment:
        'const open = /\\/\\*/; export const load = () => import("@/app/shell"); const close = /\\*\\//;',
      exceptionTraversal: 'import { secret } from "@/app/config/launchScope/../secret";',
      relativeGhost: 'import { shell } from "../app/ghost";',
      relativeMts: 'import { shell } from "../app/shell.mts";',
    };
    for (const [name, content] of Object.entries(evasions)) {
      write(root, `src/core/${name}.ts`, `${content}\n`);
    }
    write(root, "src/core/mtsSource.mts", 'import { shell } from "@/app/shell";\n');

    const violations = collectReverseLayerViolations(root);
    const flagged = new Set(violations.map((violation) => violation.file));
    for (const name of Object.keys(evasions)) {
      expect(flagged.has(`src/core/${name}.ts`), name).toBe(true);
    }
    expect(flagged.has("src/core/mtsSource.mts")).toBe(true);
    expect(
      violations.every(
        (violation) => violation.sourceLayer === "core" && violation.targetLayer === "app",
      ),
    ).toBe(true);
  });

  it("walks symlinked directories under their lexical layer and flags broken links", () => {
    const root = createRoot();
    write(root, "src/app/evil.ts", 'import { real } from "@/core/real";\n');
    fs.mkdirSync(path.join(root, "src/shared"), { recursive: true });
    fs.symlinkSync(path.join(root, "src/app"), path.join(root, "src/shared/linked"), "dir");
    fs.symlinkSync(
      path.join(root, "src/app/missing.ts"),
      path.join(root, "src/shared/broken.ts"),
    );

    const violations = collectReverseLayerViolations(root);
    expect(violations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          file: "src/shared/linked/evil.ts",
          sourceLayer: "shared",
          targetLayer: "core",
        }),
        expect.objectContaining({
          file: "src/shared/broken.ts",
          kind: "unreadable-source-file",
        }),
      ]),
    );
    // A posição real (app -> core) continua permitida.
    expect(violations.some((violation) => violation.file === "src/app/evil.ts")).toBe(false);
  });

  it("keeps canonical exceptions and type-only imports allowed in any spelling", () => {
    const root = createRoot();
    write(root, "src/core/a.ts", 'import { scope } from "@/app/config/launchScope.ts";\n');
    write(root, "src/core/b.ts", 'import { scope } from "../app/config/launchScope";\n');
    write(root, "src/core/c.ts", 'import { type Shell } from "@/app/shell";\n');
    write(
      root,
      "src/core/d.ts",
      'import type { Shell } from "@/app/shell";\n// import { shell } from "@/app/shell";\n',
    );
    write(
      root,
      "src/core/e.ts",
      'const text = "import { shell } from @/app/shell";\nexport const load = () => import("@/integrations/client");\n',
    );

    expect(collectReverseLayerViolations(root)).toEqual([]);
  });
});
