import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const CLI = resolve(
  process.cwd(),
  "tools/release/validate-vercel-build-inputs.mjs",
);

let fixtureDir;

function write(relativePath, content) {
  const absolute = join(fixtureDir, relativePath);
  mkdirSync(join(absolute, ".."), { recursive: true });
  writeFileSync(absolute, content);
}

function makeFixture() {
  fixtureDir = mkdtempSync(join(process.cwd(), ".tmp-vercel-inputs-"));
  write(
    "package.json",
    JSON.stringify({
      name: "fixture",
      scripts: {
        "build:vercel":
          "npm run typecheck:app && npm run lint && npm run build",
        "typecheck:app": "tsc -p tsconfig.app.json --noEmit",
        lint: "eslint src api",
        build: "vite build",
      },
    }),
  );
  write("package-lock.json", "{}");
  write("vercel.json", "{}");
  write("tsconfig.app.json", "{}");
  write("vite.config.ts", "export default {};\n");
  write("eslint.config.js", "export default [];\n");
  write(
    "index.html",
    '<script type="module" src="/src/main.tsx"></script>' +
      '<link rel="manifest" href="/manifest.json" />\n',
  );
  write("src/main.tsx", "export {};\n");
  write("public/manifest.json", "{}");
  write("api/example.ts", "export default 1;\n");
  write(".env", "VITE_X=1\n");
  write(".env.production", "VITE_X=1\n");
  // Exclusões legítimas que o build não consome.
  write(
    ".vercelignore",
    [
      "node_modules",
      "*.test.ts",
      "*.spec.tsx",
      "*.md",
      "!README.md",
      "docs/**",
      ".env.local",
      "/tests",
      "",
    ].join("\n"),
  );
}

function runCli() {
  const result = spawnSync(process.execPath, [CLI], {
    cwd: fixtureDir,
    encoding: "utf8",
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function appendIgnore(rule) {
  write(
    ".vercelignore",
    `node_modules\n*.test.ts\n*.md\ndocs/**\n.env.local\n${rule}\n`,
  );
}

afterEach(() => {
  if (fixtureDir) rmSync(fixtureDir, { recursive: true, force: true });
  fixtureDir = undefined;
});

describe("validate-vercel-build-inputs fail-closed", () => {
  it("passa no baseline com exclusões legítimas", () => {
    makeFixture();
    const { status, output } = runCli();
    expect(output).toContain("PASS:");
    expect(status).toBe(0);
  });

  it("reprova exclusão de subárvore ou extensão das árvores críticas", () => {
    makeFixture();
    for (const rule of [
      "src/core/",
      "public/territory/",
      "api/*.ts",
      "*.css",
      "public/*.json",
      "src/**/*.json",
    ]) {
      appendIgnore(rule);
      const { status, output } = runCli();
      expect(status, rule).toBe(1);
      expect(output, rule).toContain("excluído por .vercelignore");
    }
  });

  it("negação pontual não reabilita exclusão ampla", () => {
    makeFixture();
    appendIgnore("*.css\n!src/probe.css");
    const { status, output } = runCli();
    expect(status).toBe(1);
    expect(output).toContain("probe.css");
  });

  it("reprova env de produção excluído ou ausente", () => {
    makeFixture();
    appendIgnore(".env.production");
    let result = runCli();
    expect(result.status).toBe(1);
    expect(result.output).toContain(".env.production");

    appendIgnore("");
    rmSync(join(fixtureDir, ".env"));
    result = runCli();
    expect(result.status).toBe(1);
    expect(result.output).toContain("input crítico ausente: .env");
  });

  it("reprova asset de link do index.html excluído", () => {
    makeFixture();
    appendIgnore("public/manifest.json");
    const { status, output } = runCli();
    expect(status).toBe(1);
    expect(output).toContain("public/manifest.json");
  });

  it("segue extends do tsconfig e import dinâmico do config", () => {
    makeFixture();
    write("tsconfig.base.json", "{}");
    write(
      "tsconfig.app.json",
      '{ // comentário JSONC\n  "extends": "./tsconfig.base.json",\n}\n',
    );
    write("vite.extra.mjs", "export default {};\n");
    write(
      "vite.config.ts",
      'const extra = await import("./vite.extra.mjs");\nexport default extra;\n',
    );
    expect(runCli().status).toBe(0);

    appendIgnore("tsconfig.base.json");
    let result = runCli();
    expect(result.status).toBe(1);
    expect(result.output).toContain("tsconfig.base.json");

    appendIgnore("vite.extra.mjs");
    result = runCli();
    expect(result.status).toBe(1);
    expect(result.output).toContain("vite.extra.mjs");
  });
});
