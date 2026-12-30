import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  collectActiveVisualViolations,
  resolveLocalImport,
} from "../../tools/architecture/validate-active-visual-import-graph";

/**
 * Guard fail-closed do grafo visual ativo: o veredito e pelo alvo
 * resolvido de cada specifier local, nao pela grafia exata. Cada evasao
 * abaixo passava no validador antigo (regex de grafia exata, specifier
 * com ponto resolvido como arquivo exato e nao-resolvido silencioso).
 */

const roots: string[] = [];

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "active-visual-graph-"));
  roots.push(root);
  const base: Record<string, string> = {
    "src/app/routes/activeLazyImports.ts":
      'import { lazy } from "react";\nexport const Page = lazy(() => import("@/app/pages/Page"));\n',
    "src/app/pages/Page.tsx": "export default function Page() { return null; }\n",
    "src/app/routes/sections/AppLayoutRoutes.tsx":
      "export const R = () => null;\n",
    "src/app/routes/sections/CentralRoutes.tsx":
      "export const C = () => null;\n",
    "src/app/components/AppLayoutSidebar.tsx":
      "export const S = () => null;\n",
  };
  for (const [relative, content] of Object.entries({ ...base, ...files })) {
    const absolute = join(root, relative);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
  return root;
}

function violationsOf(files: Record<string, string>): string[] {
  return collectActiveVisualViolations(fixture(files)).violations;
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe("validate-active-visual-import-graph", () => {
  it("aceita grafo limpo com token hsl(var(--...)) e peso aprovado", () => {
    const report = collectActiveVisualViolations(
      fixture({
        "src/app/pages/Page.tsx":
          'export default function Page() { return <div className="font-semibold bg-[hsl(var(--primary)/0.1)]" style={{ fontWeight: 600 }} />; }\n',
      }),
    );
    expect(report.violations).toEqual([]);
    expect(report.graph).toContain("src/app/pages/Page.tsx");
  });

  it("resolve specifier com ponto no nome e alcanca a subarvore", () => {
    const root = fixture({
      "src/app/routes/sections/AppLayoutRoutes.tsx":
        'import { X } from "@/app/pages/pagina.visual";\nexport const R = () => X;\n',
      "src/app/pages/pagina.visual.tsx":
        'export const X = <div style={{ color: "#123456" }} />;\n',
    });
    expect(
      resolveLocalImport(
        root,
        "src/app/routes/sections/AppLayoutRoutes.tsx",
        "@/app/pages/pagina.visual",
      ),
    ).toBe("src/app/pages/pagina.visual.tsx");
    expect(collectActiveVisualViolations(root).violations.join("\n")).toContain(
      "pagina.visual.tsx: raw runtime color",
    );
  });

  it("lazy import relativo e template em activeLazyImports viram raiz", () => {
    const violations = violationsOf({
      "src/app/routes/activeLazyImports.ts":
        'import { lazy } from "react";\nexport const A = lazy(() => import("../pages/Relativa"));\nexport const B = lazy(() => import(`@/app/pages/Template`));\n',
      "src/app/pages/Relativa.tsx":
        'export default function Relativa() { return <div style={{ color: "#00ff00" }} />; }\n',
      "src/app/pages/Template.tsx":
        'export default function Template() { return <div style={{ color: "#0000ff" }} />; }\n',
    });
    expect(violations.join("\n")).toContain("Relativa.tsx: raw runtime color");
    expect(violations.join("\n")).toContain("Template.tsx: raw runtime color");
  });

  it("import sem espaco, require, concatenacao e .mts entram no grafo", () => {
    const violations = violationsOf({
      "src/app/routes/sections/AppLayoutRoutes.tsx":
        "import{y}from'../../pages/SemEspaco';\nconst z = require(\"@/app/pages/Requerida\");\nexport const R = () => [y, z, import(\"@/app/pages/\" + \"Concat\")];\n",
      "src/app/pages/SemEspaco.tsx":
        'export const y = <div style={{ color: "#654321" }} />;\n',
      "src/app/pages/Requerida.mts":
        'import { W } from "./Widget";\nexport const z = W;\n',
      "src/app/pages/Widget.tsx":
        'export const W = <div style={{ color: "#abcdef" }} />;\n',
      "src/app/pages/Concat.tsx":
        'export default function Concat() { return <div style={{ color: "#fedcba" }} />; }\n',
    });
    const joined = violations.join("\n");
    expect(joined).toContain("SemEspaco.tsx: raw runtime color");
    expect(joined).toContain("Widget.tsx: raw runtime color");
    expect(joined).toContain("Concat.tsx: raw runtime color");
  });

  it("@import de CSS e seguido e o alvo e conferido", () => {
    const violations = violationsOf({
      "src/app/routes/sections/CentralRoutes.tsx":
        'import "./estilo.css";\nexport const C = () => null;\n',
      "src/app/routes/sections/estilo.css": '@import "./oculto.css";\n',
      "src/app/routes/sections/oculto.css":
        ".b { color: #ff0000; font-family: Manrope; }\n",
    });
    const joined = violations.join("\n");
    expect(joined).toContain("oculto.css: raw runtime color");
    expect(joined).toContain("oculto.css: legacy font");
  });

  it("specifier local nao resolvido e import nao-literal falham fechado", () => {
    const violations = violationsOf({
      "src/app/routes/sections/CentralRoutes.tsx":
        'import { z } from "./nao-existe";\nconst caminho = "@/app/pages/Page";\nexport const C = () => [z, import(caminho)];\n',
    });
    const joined = violations.join("\n");
    expect(joined).toContain("./nao-existe could not be resolved");
    expect(joined).toContain("non-literal import");
  });

  it("cor hsl/oklch numerica, fontWeight, font-light e fonte legada minuscula", () => {
    const violations = violationsOf({
      "src/app/pages/Page.tsx":
        'export default function Page() { return <div className="font-light" style={{ fontWeight: 300, color: "hsl(217,91%,55%)", background: "oklch(0.7 0.1 200)", fontFamily: "dm sans" }} />; }\n',
    });
    const joined = violations.join("\n");
    expect(joined).toContain("raw runtime color");
    expect(joined).toContain("unsupported font weight 300");
    expect(joined).toContain("font-light");
    expect(joined).toContain("legacy font");
  });

  it("specifier .js resolve para o fonte .ts e query e ignorada", () => {
    const root = fixture({
      "src/app/routes/sections/AppLayoutRoutes.tsx":
        'import { X } from "@/app/pages/Widget.js";\nimport "./estilo.css?inline";\nexport const R = () => X;\n',
      "src/app/pages/Widget.tsx":
        'export const X = <div style={{ color: "#111111" }} />;\n',
      "src/app/routes/sections/estilo.css": ".a { color: #222222; }\n",
    });
    const joined = collectActiveVisualViolations(root).violations.join("\n");
    expect(joined).toContain("Widget.tsx: raw runtime color");
    expect(joined).toContain("estilo.css: raw runtime color");
  });
});
