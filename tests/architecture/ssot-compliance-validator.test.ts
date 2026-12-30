import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const VALIDATOR = join(
  process.cwd(),
  "tools/architecture/validate-ssot-compliance.ts",
);
// CLI absoluto: o spawn roda com cwd fora do repo de propósito.
// node + cli.mjs (padrao da casa): "--import <path absoluto>" quebra no
// Windows (ERR_UNSUPPORTED_ESM_URL_SCHEME, protocolo 'd:') e
// node_modules/.bin/tsx nao spawna no Windows (Heavy).
const TSX_CLI = join(process.cwd(), "node_modules/tsx/dist/cli.mjs");

function makeRoot(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "acheguese-ssot-compliance-"));
  for (const [name, content] of Object.entries(files)) {
    const filePath = join(root, name);
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, content);
  }
  return root;
}

function runValidator(
  root: string,
  extraArgs: string[] = [],
): { status: number; output: string } {
  try {
    const output = execFileSync(
      process.execPath,
      [TSX_CLI, VALIDATOR, `--root=${root}`, ...extraArgs],
      // cwd fora da fixture: a raiz não pode depender do cwd.
      { encoding: "utf8", cwd: tmpdir() },
    );
    return { status: 0, output };
  } catch (error) {
    const failed = error as { status?: number; stdout?: string; stderr?: string };
    return {
      status: failed.status ?? 1,
      output: `${failed.stdout ?? ""}${failed.stderr ?? ""}`,
    };
  }
}

function withRoot(files: Record<string, string>, run: (root: string) => void) {
  const root = makeRoot(files);
  try {
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe("validate-ssot-compliance fail-closed (onda 338B)", () => {
  it("reprova sem src/ e com src/ vazio (antes: exit 0)", () => {
    withRoot({}, (root) => {
      expect(runValidator(root).status).not.toBe(0);
    });
    withRoot({ "src/.keep": "" }, (root) => {
      expect(runValidator(root).status).not.toBe(0);
    });
  });

  it("reprova argumento desconhecido e symlink quebrado em src/", () => {
    withRoot({ "src/a.ts": "export const a = 1;\n" }, (root) => {
      expect(runValidator(root, ["--desconhecido"]).status).toBe(2);
      symlinkSync(join(root, "src", "nao-existe.ts"), join(root, "src", "link.ts"));
      expect(runValidator(root).status).not.toBe(0);
    });
  });

  it("aceita código limpo, comentário citando a regra e .eq encadeado", () => {
    withRoot(
      {
        "src/a.ts": [
          "// Não usar author_id: nem owner_id = genérico",
          "export async function f(supabase: any, user: any) {",
          "  await supabase",
          "    .from('posts')",
          "    .update({ title: 'x' })",
          "    .eq('user_id', user.id);",
          "  return { author_profile_id: 'p1' };",
          "}",
          "",
        ].join("\n"),
        // Exceção legítima por segmento de caminho.
        "src/family/FamilyService.ts":
          "export const g = (s: any, user: any) => s.insert({ user_id: user.id });\n",
      },
      (root) => {
        const result = runValidator(root);
        expect(result.output).toContain("100% conforme");
        expect(result.status).toBe(0);
      },
    );
  });

  it("reprova evasões de nomenclatura ambígua", () => {
    const evasions: Record<string, string> = {
      "src/quoted.ts": 'export const a = { "author_id": 1 };\n',
      "src/shorthand.ts": "export const author_id = 1;\nexport const b = { author_id };\n",
      "src/computed.ts": "export const c = { ['owner_id']: 2 };\n",
      "src/unicode.ts": "export const d = { author\\u005fid: 3 };\n",
      "src/comentario.ts": "export const e = { creator_id /*x*/ : 4 };\n",
      "src/modulo.mts": "export const m = { creator_id: 5 };\n",
      "src/.hidden/evil.ts": "export const h = { author_id: 6 };\n",
      "src/types/runtime.ts": "export const t = { owner_id: 7 };\n",
    };
    for (const [file, content] of Object.entries(evasions)) {
      withRoot({ [file]: content }, (root) => {
        const result = runValidator(root);
        expect(result.status, file).not.toBe(0);
        expect(result.output, file).toContain("Regra 2");
      });
    }
  });

  it("reprova user.id multilinha no payload e a armadilha substring 'auth'", () => {
    withRoot(
      {
        "src/a.ts": [
          "export async function f(supabase: any, user: any, author: any) {",
          "  await supabase.from('posts').insert({",
          "    author,",
          "    user_id: user.id,",
          "  });",
          "}",
          "",
        ].join("\n"),
      },
      (root) => {
        const result = runValidator(root);
        expect(result.status).not.toBe(0);
        expect(result.output).toContain("Regra 1");
      },
    );
  });

  it("coluna de usuário autenticado declarada passa; outra coluna ou exceção sem uso reprova", () => {
    const claim = "src/core/business/services/BusinessClaimService.ts";
    const insert = (columns: string) =>
      `export const f = (db: any, user: any) => db.insert({ ${columns} });\n`;
    withRoot({ [claim]: insert("user_id: user.id, claimer_id: user.id") }, (root) => {
      expect(runValidator(root).status).toBe(0);
    });
    withRoot(
      { [claim]: insert("user_id: user.id, claimer_id: user.id, autor: user.id") },
      (root) => {
        const result = runValidator(root);
        expect(result.status).not.toBe(0);
        expect(result.output).toContain("Regra 1");
      },
    );
    withRoot({ [claim]: insert("user_id: user.id") }, (root) => {
      const result = runValidator(root);
      expect(result.status).not.toBe(0);
      expect(result.output).toContain("AUTH_USER_COLUMNS sem uso");
    });
  });

  it("reprova user_id em contexto social em qualquer ordem/caixa", () => {
    withRoot(
      {
        "src/a.ts":
          "export const q = `INSERT INTO POSTS (USER_ID) VALUES (1)`;\n",
      },
      (root) => {
        const result = runValidator(root);
        expect(result.status).not.toBe(0);
        expect(result.output).toContain("Regra 3");
      },
    );
  });
});
