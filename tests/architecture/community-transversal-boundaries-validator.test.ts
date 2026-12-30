import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  collectViolations,
  resolveSpecifierTarget,
} from "../../tools/architecture/validate-community-transversal-boundaries";

/**
 * Guard fail-closed das fronteiras transversais de comunidade: o veredito e
 * pelo alvo resolvido do specifier, nao pela grafia exata. Cada evasao
 * abaixo passava no validador antigo (regex de grafia exata).
 */

const CORE_DIRS = [
  "src/core/community-feed",
  "src/core/community/alerts",
  "src/core/community-issues",
  "src/core/community-groups",
  "src/core/community-recommendations",
  "src/core/community-lost-found",
  "src/core/nearby",
];
const TRANSVERSAL = [
  "community-feed",
  "community-issues",
  "community-groups",
  "community-events",
  "community-recommendations",
  "community-lost-found",
];

let roots: string[] = [];

function makeTree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "acheguese-transversal-"));
  roots.push(root);
  for (const dir of [...CORE_DIRS, ...TRANSVERSAL.map((m) => `src/modules/${m}`)]) {
    mkdirSync(join(root, dir), { recursive: true });
  }
  for (const [relative, content] of Object.entries(files)) {
    const full = join(root, relative);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

afterEach(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots = [];
});

const inFeed = (content: string, name = "Page.tsx") =>
  makeTree({ [`src/modules/community-feed/pages/${name}`]: content });

describe("modulo transversal nao importa outro modulo (alvo resolvido)", () => {
  const evasions: Array<[string, string]> = [
    ["alias exato", `import { x } from "@/modules/business/pages/X";`],
    ["relativo resolvido", `import { x } from "../../business/pages/X";`],
    ["side-effect", `import "@/modules/business/setup";`],
    ["re-export", `export * from "@/modules/business";`],
    ["re-export type", `export type { X } from "@/modules/business/types";`],
    ["require", `const x = require("@/modules/business/pages/X");`],
    ["dynamic template", "const x = await import(`@/modules/business/pages/X`);"],
    ["dynamic concatenado", `const x = await import("@/modules/" + "business/pages/X");`],
    ["variavel literal", `const p = "@/modules/business/pages/X"; const x = await import(p);`],
    ["objeto literal", `const paths = { biz: "@/modules/business" }; const x = await import(paths.biz);`],
    ["template com variavel literal", "const m = \"business\"; const x = await import(`@/modules/${m}/pages/X`);"],
    ["comentario entre from e specifier", `import { x } from /* legado */ "@/modules/business/pages/X";`],
    ["backslash", String.raw`import { x } from "@\\modules\\business\\pages\\X";`],
    ["query", `import { x } from "@/modules/business/pages/X?raw";`],
    ["extensao", `import { x } from "@/modules/business/pages/X.tsx";`],
    ["index", `import { x } from "@/modules/business/index";`],
    ["segmentos dot", `import { x } from "@/modules/./business/../business/pages/X";`],
    ["prefixo dinamico nao resolvivel", "const x = await import(`@/modules/${name}/pages/X`);"],
    ["vi.mock", `vi.mock("@/modules/business/pages/X");`],
  ];

  it.each(evasions)("detecta: %s", (_label, content) => {
    const violations = collectViolations(inFeed(content));
    expect(violations.some((v) => v.includes("outro modulo"))).toBe(true);
  });

  it("detecta em .mts/.mjs/.cjs", () => {
    for (const ext of ["mts", "mjs", "cjs", "cts"]) {
      const root = inFeed(`import { x } from "@/modules/business";`, `helper.${ext}`);
      expect(collectViolations(root).some((v) => v.includes("outro modulo"))).toBe(true);
    }
  });

  it("permite import relativo/alias do proprio modulo e de core/shared", () => {
    const root = inFeed(`
      import { a } from "../types";
      import { b } from "@/modules/community-feed/types";
      import { c } from "@/core/community-feed/hooks/useFeed";
      import { d } from "@/shared/utils/cn";
      import { e } from "react";
    `);
    expect(collectViolations(root)).toEqual([]);
  });

  it("nao flagra mencao em comentario/string nem core/community-feed", () => {
    const root = inFeed(`
      // import { x } from "@/modules/business";
      const doc = "from '@/modules/business'";
      import { c } from "@/core/community-feed";
    `);
    expect(collectViolations(root)).toEqual([]);
  });
});

describe("modulo transversal nao acessa Supabase direto", () => {
  const evasions: Array<[string, string]> = [
    ["dot", `await supabase.from("posts");`],
    ["bracket", `await supabase["from"]("posts");`],
    ["optional chain", `await supabase?.rpc?.("fn");`],
    ["optional bracket", `await supabase?.["auth"].getUser();`],
    ["comentario entre membros", `await supabase /* c */ . /* c */ from("posts");`],
    ["alias", `const db = supabase; await db.from("posts");`],
    ["alias encadeado", `const db = supabase; const client = db; await client.storage.from("b");`],
    ["destructuring", `const { from } = supabase; await from("posts");`],
    ["destructuring renomeado", `const { rpc: call } = supabase; await call("fn");`],
    ["destructuring de objeto com supabase", `const { supabase: db } = ctx; await db.from("posts");`],
    ["import client canonico relativo", `import { supabase } from "../../../integrations/supabase/client";`],
    ["import client com extensao/query", `import { supabase } from "@/integrations/supabase/client.ts?v=1";`],
    ["import pacote supabase-js", `import { createClient } from "@supabase/supabase-js";`],
    ["require pacote supabase-js", `const { createClient } = require("@supabase/supabase-js/dist/main");`],
  ];

  it.each(evasions)("detecta: %s", (_label, content) => {
    const violations = collectViolations(inFeed(content));
    expect(violations.some((v) => v.includes("Supabase direto"))).toBe(true);
  });

  it("nao flagra propriedade alheia nem mencao em string", () => {
    const root = inFeed(`
      const label = "supabase.from('posts')";
      const value = config.supabase;
    `);
    expect(collectViolations(root)).toEqual([]);
  });
});

describe("core/community legado e agregador @/modules/community", () => {
  it("transversal: core/community/* e barrel proibidos, launch canonico permitido", () => {
    const bad = inFeed(`import { x } from "../../../core/community/services/X";`);
    expect(collectViolations(bad).some((v) => v.includes("core/community"))).toBe(true);

    const barrel = inFeed(`import { x } from "@/core/community/index";`);
    expect(collectViolations(barrel).some((v) => v.includes("core/community"))).toBe(true);

    const ok = inFeed(
      `import { SALVADOR_COMMUNITY_LAUNCH_CLUSTER } from "@/core/community/config/communityLaunch";`,
    );
    expect(collectViolations(ok)).toEqual([]);
  });

  it("app/core/shared: agregador legado por qualquer grafia", () => {
    for (const content of [
      `import { x } from "@/modules/community/pages/X";`,
      `import { x } from "../../modules/community";`,
      `export * from "@/modules/community/index.ts";`,
      "const x = await import(`@/modules/community/${page}`);",
    ]) {
      const root = makeTree({ "src/app/pages/Home.tsx": content });
      expect(collectViolations(root).some((v) => v.includes("agregador legado"))).toBe(true);
    }
  });

  it("app: barrel core/community e subpath proibidos; launch permitido com extensao", () => {
    const barrel = makeTree({ "src/app/pages/Home.tsx": `import { x } from "@/core/community";` });
    expect(collectViolations(barrel).some((v) => v.includes("barrel"))).toBe(true);

    const sub = makeTree({
      "src/modules/business/pages/Shop.tsx": `import { x } from "../../../core/community/services/X";`,
    });
    expect(collectViolations(sub).some((v) => v.includes("core/community"))).toBe(true);

    const ok = makeTree({
      "src/app/pages/Home.tsx": `import { c } from "@/core/community/config/communityLaunch.ts";`,
    });
    expect(collectViolations(ok)).toEqual([]);
  });

  it("nao flagra community-feed/community-events (segmentos distintos)", () => {
    const root = makeTree({
      "src/app/pages/Home.tsx": `
        import { a } from "@/modules/community-events/pages/X";
        import { b } from "@/core/community-feed/pages/Y";
        const audit = "src/modules/community-events/components/EventTickets.tsx";
      `,
    });
    expect(collectViolations(root)).toEqual([]);
  });
});

describe("arvore fail-closed", () => {
  it("modulo transversal ou core ausente e violacao nomeada", () => {
    const root = makeTree({});
    rmSync(join(root, "src/modules/community-groups"), { recursive: true, force: true });
    rmSync(join(root, "src/core/nearby"), { recursive: true, force: true });
    const violations = collectViolations(root);
    expect(violations).toContain("Modulo transversal ausente: src/modules/community-groups");
    expect(violations).toContain("Core transversal ausente: src/core/nearby");
  });

  it("symlink de diretorio e symlink quebrado nao escondem codigo", () => {
    const root = inFeed(`export const ok = true;`);
    const outside = join(root, "outside");
    mkdirSync(outside, { recursive: true });
    writeFileSync(join(outside, "evil.ts"), `import { x } from "@/modules/business";`);
    symlinkSync(outside, join(root, "src/modules/community-feed/linked"), "dir");
    symlinkSync(join(root, "nao-existe"), join(root, "src/modules/community-feed/broken.ts"));
    const violations = collectViolations(root);
    expect(violations.some((v) => v.includes("symlink de diretorio"))).toBe(true);
    expect(violations.some((v) => v.includes("symlink quebrado"))).toBe(true);
  });

  it("arquivo linkado e escaneado pelo caminho do link", () => {
    const root = makeTree({ "shared-evil.ts": `import { x } from "@/modules/business";` });
    mkdirSync(join(root, "src/modules/community-feed/pages"), { recursive: true });
    symlinkSync(
      join(root, "shared-evil.ts"),
      join(root, "src/modules/community-feed/pages/Linked.ts"),
    );
    expect(collectViolations(root).some((v) => v.includes("outro modulo"))).toBe(true);
  });
});

describe("resolveSpecifierTarget", () => {
  it("normaliza alias, relativo, backslash, query, extensao e index", () => {
    const from = "src/modules/community-feed/pages/Page.tsx";
    expect(resolveSpecifierTarget("@/modules/business/index.tsx?v=1", from)).toBe("src/modules/business");
    expect(resolveSpecifierTarget("../../business/pages/X", from)).toBe("src/modules/business/pages/X");
    expect(resolveSpecifierTarget(String.raw`@\core\community\config\communityLaunch`, from)).toBe(
      "src/core/community/config/communityLaunch",
    );
    expect(resolveSpecifierTarget("react", from)).toBeNull();
    expect(resolveSpecifierTarget("@supabase/supabase-js", from)).toBeNull();
  });
});
