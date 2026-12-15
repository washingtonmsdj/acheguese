import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const GATE = "tools/security/validate-server-env-allowlist.mjs";

function runGateOnRepo(): { status: number; output: string } {
  try {
    const output = execFileSync("node", [GATE], { encoding: "utf8" });
    return { status: 0, output };
  } catch (error) {
    const e = error as { status?: number; stdout?: string; stderr?: string };
    return { status: e.status ?? 1, output: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
}

function runGateOnFixture(files: Record<string, string>): {
  status: number;
  output: string;
} {
  const root = mkdtempSync(join(tmpdir(), "server-env-allowlist-"));
  const base: Record<string, string> = {
    "docs/09-reference/EDGE_FUNCTION_SECRETS.md": "",
    ".env.example": "",
    ".env.local.example": "",
    "supabase/functions/demo/index.ts": 'const x = Deno.env.get("BASE_URL");\n',
    ...files,
  };
  for (const [rel, content] of Object.entries(base)) {
    const path = join(root, rel);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content, "utf8");
  }
  try {
    const output = execFileSync("node", [GATE, root], { encoding: "utf8" });
    return { status: 0, output };
  } catch (error) {
    const e = error as { status?: number; stdout?: string; stderr?: string };
    return { status: e.status ?? 1, output: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
}

describe("server env allowlist gate", () => {
  it("repo atual alinhado: codigo, allowlist, checklist e templates", () => {
    const result = runGateOnRepo();
    expect(result.output).toContain("PASS");
    expect(result.status).toBe(0);
  });

  it("reprova env server nova fora da allowlist", () => {
    const result = runGateOnFixture({
      "supabase/functions/demo/index.ts":
        'const key = Deno.env.get("NOVA_CHAVE_SECRETA");\n',
    });
    expect(result.status).toBe(1);
    expect(result.output).toContain("NOVA_CHAVE_SECRETA");
    expect(result.output).toContain("fora da allowlist");
  });

  it("reprova chave de browser e process.env no server", () => {
    const vite = runGateOnFixture({
      "supabase/functions/demo/index.ts":
        'const key = Deno.env.get("VITE_SUPABASE_URL");\n',
    });
    expect(vite.status).toBe(1);
    expect(vite.output).toContain("chave de browser");

    const node = runGateOnFixture({
      "supabase/functions/demo/index.ts": "const x = process.env.HOME;\n",
    });
    expect(node.status).toBe(1);
    expect(node.output).toContain("process.env proibido");
  });

  it("reprova leitura dinamica fora dos sites aprovados", () => {
    const result = runGateOnFixture({
      "supabase/functions/demo/index.ts":
        "const key = Deno.env.get(someVariable);\n",
    });
    expect(result.status).toBe(1);
    expect(result.output).toContain("leitura dinamica");
  });

  it("checklist por palavra inteira: substring de outra chave nao conta", () => {
    const result = runGateOnFixture({
      "docs/09-reference/EDGE_FUNCTION_SECRETS.md":
        "MOBILITY_ROUTING_BASE_URL\n",
    });
    expect(result.status).toBe(1);
    expect(result.output).toContain(
      "BASE_URL: fora do checklist EDGE_FUNCTION_SECRETS.md",
    );
    expect(result.output).not.toContain(
      "MOBILITY_ROUTING_BASE_URL: fora do checklist",
    );
  });

  it("reprova chave fora do .env.local.example mesmo presente no .env.example", () => {
    const result = runGateOnFixture({
      ".env.example": "BASE_URL=\n",
    });
    expect(result.status).toBe(1);
    expect(result.output).toContain(
      "BASE_URL: fora do template .env.local.example",
    );
    expect(result.output).not.toContain(
      "  BASE_URL: fora do template .env.example\n",
    );
  });
});
