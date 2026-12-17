import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Ratchet de skip e2e (onda 12/13 QA): tetos medidos no tip efaa193e7
 * (47 test.skip( em 25 arquivos; 10 skip(true, "...não encontrado...");
 * 1 describe.skip sem issue). Tetos só descem — baixar exige remover
 * skip, nunca editar o número para cima. Skip novo legítimo (credencial/
 * fixture) entra trocando por um removido ou com decisão registrada.
 */
const MAX_TEST_SKIP = 47;
const MAX_SKIP_TRUE_NOT_FOUND = 10;
const MAX_DESCRIBE_SKIP = 1;

const root = resolve(process.cwd(), "tests/e2e");

function collect(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : collect(path);
    return entry.name.endsWith(".spec.ts") ? [path] : [];
  });
}

const sources = collect(root).map((path) => readFileSync(path, "utf8"));
const count = (re: RegExp) =>
  sources.reduce((total, src) => total + (src.match(re)?.length ?? 0), 0);

describe("e2e skip ratchet", () => {
  it("total de test.skip( não cresce", () => {
    expect(count(/\btest\.skip\(/g)).toBeLessThanOrEqual(MAX_TEST_SKIP);
  });

  it("skip(true, não encontrado) — falha disfarçada — não cresce", () => {
    expect(
      count(/test\.skip\(\s*true\s*,\s*['"][^'"]*(não encontrad|nao encontrad)/gi),
    ).toBeLessThanOrEqual(MAX_SKIP_TRUE_NOT_FOUND);
  });

  it("describe.skip (suíte morta) não cresce", () => {
    expect(count(/\bdescribe\.skip\(/g)).toBeLessThanOrEqual(MAX_DESCRIBE_SKIP);
  });

  it("todo test.skip( tem motivo textual não-vazio", () => {
    // Formas legítimas: test.skip(cond, "motivo") / test.skip(true, "motivo").
    // test.skip() sem argumento reprova.
    expect(count(/\btest\.skip\(\s*\)/g)).toBe(0);
  });
});
