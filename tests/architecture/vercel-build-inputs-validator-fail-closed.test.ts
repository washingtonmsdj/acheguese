import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Onda 293B: validate-vercel-build-inputs era verde falso em tres frentes:
// (1) import local nao resolvido no grafo dos entrypoints do build era
//     ignorado em silencio;
// (2) import() dinamico com string literal nao era seguido, entao o alvo
//     podia ser excluido pelo .vercelignore sem reprovar;
// (3) so o diretorio public/ era conferido contra o .vercelignore, nao os
//     arquivos dentro dele: "public/robots.txt" ou "*.txt" no ignore
//     tirava robots/sitemap/sw do deploy com o gate verde.
// Alem disso public/ vazio passava e .vercelignore ausente estourava stack.

const VALIDATOR = resolve(
  process.cwd(),
  "tools/release/validate-vercel-build-inputs.mjs",
);

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

function write(root: string, relative: string, content: string): void {
  const absolute = join(root, relative);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, content);
}

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "vercel-inputs-validator-"));
  roots.push(root);
  for (const [relative, content] of Object.entries(files)) {
    write(root, relative, content);
  }
  return root;
}

function run(root: string) {
  return spawnSync("node", [VALIDATOR], { cwd: root, encoding: "utf8" });
}

const FIXED_INPUTS: Record<string, string> = {
  "package-lock.json": "{}\n",
  "vercel.json": "{}\n",
  ".vercelignore": "node_modules\n",
};

function viteFixture(extra: Record<string, string> = {}): string {
  return fixture({
    ...FIXED_INPUTS,
    "package.json": JSON.stringify({
      scripts: { "build:vercel": "npm run build", build: "vite build" },
    }),
    "vite.config.ts": "export default {};\n",
    "index.html": '<script type="module" src="/src/main.tsx"></script>\n',
    "src/main.tsx": "export {};\n",
    ".env": "VITE_EXAMPLE=placeholder\n",
    ".env.production": "VITE_EXAMPLE=placeholder\n",
    "public/robots.txt": "User-agent: *\n",
    "public/sitemap.xml": "<urlset />\n",
    ...extra,
  });
}

function nodeFixture(
  entrypoint: string,
  extra: Record<string, string> = {},
): string {
  return fixture({
    ...FIXED_INPUTS,
    "package.json": JSON.stringify({
      scripts: { "build:vercel": "node tools/build.mjs" },
    }),
    "tools/build.mjs": entrypoint,
    ...extra,
  });
}

describe("validate-vercel-build-inputs fail-closed", () => {
  it("aprova fixture vite integra e o repo real", () => {
    const result = run(viteFixture());
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("PASS:");

    const real = run(process.cwd());
    expect(real.status, real.stderr).toBe(0);
    expect(real.stdout).toContain("PASS:");
  });

  it("reprova arquivo de public/ excluido por caminho no .vercelignore", () => {
    const result = run(
      viteFixture({ ".vercelignore": "node_modules\npublic/robots.txt\n" }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("public/robots.txt");
  });

  it("reprova arquivo de public/ excluido por glob no .vercelignore", () => {
    const result = run(
      viteFixture({ ".vercelignore": "node_modules\n*.txt\n" }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("public/robots.txt");
  });

  it("reprova public/ vazio (0 arquivos nunca e verde)", () => {
    const root = viteFixture();
    rmSync(join(root, "public"), { recursive: true, force: true });
    mkdirSync(join(root, "public"), { recursive: true });
    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("public");
  });

  it("reprova import local nao resolvido no entrypoint do build", () => {
    const result = run(nodeFixture('import "./missing.mjs";\n'));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("./missing.mjs");
  });

  it("segue import() dinamico e reprova alvo excluido pelo .vercelignore", () => {
    const result = run(
      nodeFixture('await import("./lazy.mjs");\n', {
        "tools/lazy.mjs": "export {};\n",
        ".vercelignore": "node_modules\ntools/lazy.mjs\n",
      }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("tools/lazy.mjs");
  });

  it("aprova import() dinamico integro", () => {
    const result = run(
      nodeFixture('await import("./lazy.mjs");\n', {
        "tools/lazy.mjs": "export {};\n",
      }),
    );
    expect(result.status, result.stderr).toBe(0);
  });

  it("reprova sem stack quando .vercelignore esta ausente", () => {
    const root = nodeFixture("export {};\n");
    rmSync(join(root, ".vercelignore"), { force: true });
    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("FAIL:");
    expect(result.stderr).not.toContain("node:internal");
  });
});
