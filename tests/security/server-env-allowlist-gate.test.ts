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

  it("reprova leitura fora do padrao antigo: crase, minuscula, espacos e .js", () => {
    const cases: Record<string, string>[] = [
      {
        "supabase/functions/demo/index.ts":
          "const key = Deno.env.get(`NOVA_CHAVE_SECRETA`);\n",
      },
      {
        "supabase/functions/demo/index.ts":
          'const key = Deno.env.get("nova_chave_secreta");\n',
      },
      {
        "supabase/functions/demo/index.ts":
          'const key = Deno.env .get("NOVA_CHAVE_SECRETA");\n',
      },
      {
        "supabase/functions/demo/extra.js":
          'const key = Deno.env.get("NOVA_CHAVE_SECRETA");\n',
      },
      {
        "supabase/functions/demo/index.ts":
          "const key = getRequiredEnv(`NOVA_CHAVE_SECRETA`);\n",
      },
    ];
    for (const files of cases) {
      const result = runGateOnFixture(files);
      expect(result.status).toBe(1);
      expect(result.output).toContain("fora da allowlist");
    }
  });

  it("reprova dump, alias e argumento nao-literal de env", () => {
    const dump = runGateOnFixture({
      "supabase/functions/demo/index.ts":
        "const all = Deno.env.toObject();\nconst s = all.NOVA_CHAVE_SECRETA;\n",
    });
    expect(dump.status).toBe(1);
    expect(dump.output).toContain("Deno.env.toObject proibido");

    const alias = runGateOnFixture({
      "supabase/functions/demo/index.ts":
        'const env = Deno.env;\nconst key = env.get("NOVA_CHAVE_SECRETA");\n',
    });
    expect(alias.status).toBe(1);
    expect(alias.output).toContain("alias ou dump");

    const concat = runGateOnFixture({
      "supabase/functions/demo/index.ts":
        'const key = Deno.env.get("NOVA_" + "CHAVE_SECRETA");\n',
    });
    expect(concat.status).toBe(1);
    expect(concat.output).toContain("argumento nao-literal");

    const interpolated = runGateOnFixture({
      "supabase/functions/demo/index.ts":
        "const key = Deno.env.get(`NOVA_${suffix}`);\n",
    });
    expect(interpolated.status).toBe(1);
    expect(interpolated.output).toContain("argumento nao-literal");
  });

  it("crase com chave da allowlist nao reprova como fora da allowlist", () => {
    const result = runGateOnFixture({
      "supabase/functions/demo/index.ts":
        "const url = Deno.env.get(`BASE_URL`);\n",
    });
    expect(result.output).not.toContain("fora da allowlist");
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
