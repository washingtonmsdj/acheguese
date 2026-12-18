import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// Onda 342B: check-ssot-compliance (check:ssot, pre-commit) fail-closed.
// Fixture = stubs de todos os owners do registry + arquivos do caso.
const REPO = process.cwd();
const VALIDATOR = path.join(REPO, "tools/architecture/check-ssot-compliance.ts");
// node + cli.mjs: node_modules/.bin/tsx nao spawna no Windows (Heavy).
const TSX_CLI = path.join(REPO, "node_modules/tsx/dist/cli.mjs");
const tempDirs: string[] = [];

function makeFixture(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "check-ssot-"));
  tempDirs.push(root);
  const source = fs.readFileSync(VALIDATOR, "utf8");
  for (const match of source.matchAll(/'(src\/[\w./-]+\.ts)'/g)) {
    const target = path.join(root, match[1]);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (!fs.existsSync(target)) fs.writeFileSync(target, "export {};\n");
  }
  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(root, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return root;
}

function run(root: string, cwd = REPO) {
  const result = spawnSync(process.execPath, [TSX_CLI, VALIDATOR, root], { cwd, encoding: "utf8", timeout: 120_000 });
  return { status: result.status, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("check-ssot-compliance fail-closed", () => {
  it("fixture limpa passa, inclusive comentário/string/Array.from/union não-protegida", () => {
    const root = makeFixture({
      "src/core/x/services/OkService.ts":
        "import { supabase } from '@/integrations/supabase';\nexport const q = () => supabase.from('profiles');\n",
      "src/app/pages/Ok.tsx":
        "// supabase.from('profiles')\nexport const s = \"supabase.from('profiles')\";\nexport const a = Array.from('abc');\n",
      "src/core/business/niches/pizzaria/PizzaLike.ts":
        "export async function f(table: 'pizza_sizes' | 'pizza_flavors') { return supabase.from(table); }\n",
      "src/core/public-identity/adapters/BusinessIdentityAdapter.ts":
        "export const q = () => supabase.from('business_slug_history');\n",
    });
    const { status, output } = run(root, os.tmpdir());
    expect(output).toContain("No SSOT violations");
    expect(status).toBe(0);
  });

  it("evasões de grafia e spoofs de caminho reprovam", () => {
    const cases: Record<string, string> = {
      "src/app/pages/Backtick.tsx": "export const a = db.from(`profiles`);\n",
      "src/app/pages/Element.tsx": "export const a = db['from']('profiles');\n",
      "src/app/pages/Optional.tsx": "export const a = db.from?.('profiles');\n",
      "src/app/pages/Concat.tsx": "export const a = db.from('prof' + 'iles');\n",
      "src/app/pages/Template.tsx": "export const a = db.from(`prof${'iles'}`);\n",
      "src/core/x/ConstTable.ts": "const T = 'profiles';\nexport const a = db.from(T);\n",
      "src/core/x/Escape.ts": "export const a = db.from('prof\\u0069les');\n",
      "src/core/x/SlugHistory.ts": "export const a = db.from('business_slug_history');\n",
      "src/app/pages/Mod.mts": "export const a = supabase.from('profiles');\n",
      "src/app/pages/services/Spoof.tsx": "export const a = supabase.from('profiles');\n",
      "src/app/pages/e2e/Spoof.tsx": "export const a = supabase.from('profiles');\n",
      "src/core/x/components/FakeProfileService.ts.tsx": "export const a = db.from('profiles');\n",
      "src/app/pages/SideEffect.tsx": "import '@/integrations/supabase/client';\nexport {};\n",
      "src/app/pages/Relative.tsx": "import { supabase } from '../../integrations/supabase/client';\nexport { supabase };\n",
      "src/app/pages/Dynamic.tsx": "export const load = () => import('@/integrations/supabase/client');\n",
      "src/core/x/DynamicTable.ts": "export const a = (t: string) => supabase.from(t);\n",
      "src/core/x/UnionProtected.ts":
        "export const a = (t: 'pizza_sizes' | 'profiles') => supabase.from(t);\n",
    };
    const { status, output } = run(makeFixture(cases));
    expect(status).toBe(1);
    for (const rel of Object.keys(cases)) expect(output).toContain(rel);
  });

  it("src ausente/vazio, symlink e owner fantasma reprovam (erro != vazio)", () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "check-ssot-empty-"));
    tempDirs.push(empty);
    expect(run(empty).status).toBe(1);
    fs.mkdirSync(path.join(empty, "src"));
    expect(run(empty).status).toBe(1);

    const linked = makeFixture({ "src/core/x/Real.ts": "export {};\n" });
    fs.symlinkSync(
      path.join(linked, "src/core/x/Real.ts"),
      path.join(linked, "src/core/x/Linked.ts"),
    );
    const linkRun = run(linked);
    expect(linkRun.status).toBe(1);
    expect(linkRun.output).toContain("Linked.ts");

    const stale = makeFixture({});
    fs.rmSync(path.join(stale, "src/core/profiles/services/ProfileService.ts"));
    const staleRun = run(stale);
    expect(staleRun.status).toBe(1);
    expect(staleRun.output).toContain("registry is stale");
  });
});
