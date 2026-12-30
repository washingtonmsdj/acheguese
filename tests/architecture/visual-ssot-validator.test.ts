import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Onda 341B: validate-visual-ssot fail-closed. Fixture = cópia dos
// arquivos reais exigidos pelo gate; cada caso muta a cópia.
const REPO = process.cwd();
const VALIDATOR = path.join(REPO, "tools/architecture/validate-visual-ssot.ts");
// node + cli.mjs: node_modules/.bin/tsx nao spawna no Windows (Heavy).
const TSX_CLI = path.join(REPO, "node_modules/tsx/dist/cli.mjs");

let baseFixture = "";
const tempDirs: string[] = [];

function requiredFiles(): string[] {
  const source = fs.readFileSync(VALIDATOR, "utf8");
  const files = new Set<string>();
  for (const match of source.matchAll(
    /'((?:src|public|supabase)\/[\w./-]+|index\.html|tailwind\.config\.ts)'/g,
  )) {
    files.add(match[1]);
  }
  const lazy = fs.readFileSync(
    path.join(REPO, "src/app/routes/activeLazyImports.ts"),
    "utf8",
  );
  for (const match of lazy.matchAll(/import\(["']@\/([^"']+)["']\)/g)) {
    for (const ext of [".tsx", ".ts", ".jsx", ".js"]) {
      const candidate = `src/${match[1]}${ext}`;
      if (fs.existsSync(path.join(REPO, candidate))) files.add(candidate);
    }
  }
  return [...files].filter((f) => fs.existsSync(path.join(REPO, f)) && fs.statSync(path.join(REPO, f)).isFile());
}

function makeFixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "visual-ssot-341b-"));
  tempDirs.push(dir);
  fs.cpSync(baseFixture, dir, { recursive: true });
  return dir;
}

function append(dir: string, relative: string, text: string): void {
  fs.appendFileSync(path.join(dir, relative), `\n${text}\n`);
}

function run(root: string, cwd = REPO) {
  const result = spawnSync(process.execPath, [TSX_CLI, VALIDATOR, root], {
    cwd,
    encoding: "utf8",
    timeout: 60_000,
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

beforeAll(() => {
  baseFixture = fs.mkdtempSync(path.join(os.tmpdir(), "visual-ssot-341b-base-"));
  tempDirs.push(baseFixture);
  for (const relative of requiredFiles()) {
    const target = path.join(baseFixture, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(REPO, relative), target);
  }
});

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("visual SSOT validator fail-closed (onda 341B)", () => {
  it("fixture limpa passa; comentário e hsl(var(--token)) não são violação", () => {
    const dir = makeFixture();
    append(dir, "index.html", "<!-- DM Sans #FF0000 -->");
    append(dir, "src/styles/subjects.css", ".x { color: hsl(var(--territory-brand)); }");
    const { status, output } = run(dir);
    expect(output).toContain("Visual identity SSOT valid");
    expect(status).toBe(0);
  }, 120_000);

  it("raiz é o repo do script, não o cwd", () => {
    const result = spawnSync(process.execPath, [TSX_CLI, VALIDATOR], {
      cwd: os.tmpdir(),
      encoding: "utf8",
      timeout: 60_000,
    });
    expect(result.status).toBe(0);
  }, 120_000);

  it("evasões por grafia equivalente reprovam", () => {
    const dir = makeFixture();
    append(dir, "src/app/pages/LoginPage.tsx", "const a = 'text-red-' + '600';");
    append(dir, "src/app/pages/ResetPasswordPage.tsx", "const b = `bg-emerald-${'500'}`;");
    append(dir, "src/app/features/onboarding/pages/CadastroPage.tsx", "const c = 'font-black';");
    append(dir, "src/app/pages/TermosPage.tsx", "const d = { fontWeight: 900 };");
    append(dir, "src/app/pages/DPOContactPage.tsx", "const e = 'hsl(10 50% 50%)';");
    append(dir, "src/app/pages/EmailLogsPage.tsx", "const f = { color: 'red' };");
    append(dir, "src/app/pages/ContactPage.tsx", "const g = 'DM' + ' Sans';");
    append(dir, "src/app/pages/PrivacySettingsPage.tsx", "const h = 'outline-red-600';");
    append(dir, "src/modules/profile/pages/ContaSegurancaPage.tsx", "const i = 'fill-blue-[500]';");
    append(dir, "src/modules/business/dashboard/pages/BusinessOverviewPage.tsx", "const j = { fontWeight: 800 };");
    append(dir, "src/modules/business/dashboard/pages/BusinessSettingsPage.tsx", "const k = 'var( --brand-petroleum, red)';");
    append(dir, "src/app/pages/EmpresasLandingPage.tsx", "const l = 'text-emerald-500/[0.5]';");
    append(dir, "src/core/maps/components/v3/MapLibreAdapterRuntime.tsx", "const m = { fontFamily: 'Roboto' };");
    append(dir, "src/core/routing/components/BrasilShowcasePage.tsx", "const n = 'oklch(0.5 0.1 20)';");
    append(dir, "src/app/pages/ComoFuncionaPage.tsx", "const o = '\\u0023FF0000';");
    const { status, output } = run(dir);
    expect(status).toBe(1);
    for (const file of [
      "LoginPage.tsx", "ResetPasswordPage.tsx", "CadastroPage.tsx", "TermosPage.tsx",
      "DPOContactPage.tsx", "EmailLogsPage.tsx", "ContactPage.tsx",
      "PrivacySettingsPage.tsx", "ContaSegurancaPage.tsx", "BusinessOverviewPage.tsx",
      "BusinessSettingsPage.tsx", "EmpresasLandingPage.tsx", "MapLibreAdapterRuntime.tsx",
      "BrasilShowcasePage.tsx", "ComoFuncionaPage.tsx",
    ]) {
      expect(output).toContain(file);
    }
  }, 120_000);

  it("token canônico só em comentário ou com override reprova", () => {
    const dir = makeFixture();
    const cssPath = path.join(dir, "src/index.css");
    const css = fs.readFileSync(cssPath, "utf8")
      .replace("--territory-brand: 224 100% 53%;", "/* --territory-brand: 224 100% 53%; */")
      .concat("\n.light { --territory-brand: 0 0% 0%; }\n.outro { --territory-ink: 0 0% 0%; }\n");
    fs.writeFileSync(cssPath, css);
    const { status, output } = run(dir);
    expect(status).toBe(1);
    expect(output).toContain("--territory-brand: 224 100% 53%; must appear exactly once in .light");
    expect(output).toContain("--territory-ink redeclared in .outro");
  }, 120_000);

  it("arquivo exigido como symlink ou ausente reprova", () => {
    const dir = makeFixture();
    const login = path.join(dir, "src/app/pages/LoginPage.tsx");
    fs.rmSync(login);
    fs.symlinkSync(path.join(dir, "src/app/pages/ResetPasswordPage.tsx"), login);
    fs.rmSync(path.join(dir, "src/app/pages/TermosPage.tsx"));
    const { status, output } = run(dir);
    expect(status).toBe(1);
    expect(output).toContain("LoginPage.tsx: required visual identity file is not a regular file");
    expect(output).toContain("TermosPage.tsx: required visual identity owner/consumer is missing");
  }, 120_000);

  it("lazy import relativo entra no grafo; dinâmico e irresolvível reprovam", () => {
    const dir = makeFixture();
    fs.writeFileSync(
      path.join(dir, "src/app/routes/Evil341.tsx"),
      "export const x = 'hsl(10 50% 50%)';\n",
    );
    append(
      dir,
      "src/app/routes/activeLazyImports.ts",
      'export const Evil = lazy(() => import("./Evil341"));',
    );
    const relative = run(dir);
    expect(relative.status).toBe(1);
    expect(relative.output).toContain("Evil341.tsx");

    const dir2 = makeFixture();
    append(
      dir2,
      "src/app/routes/activeLazyImports.ts",
      "export const Dyn = lazy(() => import(someSpecifier));\n" +
        'export const Gone = lazy(() => import("@/app/pages/NaoExiste341"));',
    );
    const dynamic = run(dir2);
    expect(dynamic.status).toBe(1);
    expect(dynamic.output).toContain("non-literal active lazy import");
    expect(dynamic.output).toContain("could not be resolved");
  }, 120_000);

  it("e-mail com hex curto não canônico ou rgb cru reprova", () => {
    const dir = makeFixture();
    append(
      dir,
      "supabase/templates/confirmation.html",
      '<p style="color:#F00;background:rgb(1,2,3)">x</p>',
    );
    const { status, output } = run(dir);
    expect(status).toBe(1);
    expect(output).toContain("confirmation.html");
  }, 120_000);
});
