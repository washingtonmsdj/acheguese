import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Ratchet das variantes de regex de UUID (decisão 2026-12-14).
 *
 * Formato canônico: hex hifenizado 8-4-4-4-12 de qualquer versão/variante,
 * rejeitando nil/max — ver `src/shared/utils/validation.ts` (cliente) e
 * `supabase/functions/_shared/security.ts` (Edge). Código novo importa
 * `isValidUUID`/`UUID_REGEX` de lá; não cola regex inline nova.
 *
 * Histórico do baseline: 61 arquivos com cópia inline na data da decisão
 * (frouxa duplicada e estrita v1-v5), zerado em lotes — frouxa duplicada
 * (11 sítios, delta só nil/max), estrita do cliente (26 arquivos em
 * `src/`) e estrita do Edge (24 arquivos). O lote do Edge ainda achou
 * 2 cópias malformadas fora do baseline (`community-rpc` e
 * `professional-notifications-rpc`: faltava o grupo `-{3}` antes do
 * trecho final, então `requireUuid` rejeitava todo UUID real) — a
 * variante `malformed` abaixo trava o retorno delas. Delta da migração
 * estrita -> canônico: id semeado fora de v1-v5 e v6-v8 passa; nil/max
 * segue rejeitado. Baseline vazio: qualquer cópia inline nova reprova,
 * e as variantes frouxa duplicada/estrita/só-v4/malformada não voltam
 * em lugar nenhum fora das fontes canônicas.
 */

const ROOT = process.cwd();

const VARIANTS: Record<string, string> = {
  loose:
    "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
  strict:
    "[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}",
  v4: "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}",
  // Estrita sem o grupo `-{3}`: nunca casa UUID real (bug achado no lote Edge).
  malformed:
    "[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{12}",
};

const CANONICAL = new Set([
  "src/shared/utils/validation.ts",
  "supabase/functions/_shared/security.ts",
]);

const BASELINE: Record<string, string[]> = {};

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(entry.name) &&
      !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)
      ? [full]
      : [];
  });
}

function scan(): Record<string, string[]> {
  const found: Record<string, string[]> = {};
  for (const root of ["src", "supabase/functions"]) {
    for (const file of walk(path.join(ROOT, root))) {
      const relative = path.relative(ROOT, file).split(path.sep).join("/");
      if (CANONICAL.has(relative)) continue;
      const text = fs.readFileSync(file, "utf8").toLowerCase();
      const variants = Object.entries(VARIANTS)
        .filter(([, literal]) => text.includes(literal))
        .map(([name]) => name);
      if (variants.length > 0) found[relative] = variants;
    }
  }
  return found;
}

describe("uuid regex variants ratchet", () => {
  it("nenhuma cópia inline nova além do baseline congelado", () => {
    const found = scan();
    const added = Object.keys(found).filter((file) => !(file in BASELINE));
    expect(
      added,
      "importe isValidUUID/UUID_REGEX da fonte canônica em vez de colar regex",
    ).toEqual([]);
  });

  it("baseline só encolhe: entrada migrada sai da lista", () => {
    const found = scan();
    const stale = Object.keys(BASELINE).filter((file) => !(file in found));
    expect(stale, "remova do BASELINE o arquivo já migrado").toEqual([]);
    for (const [file, variants] of Object.entries(BASELINE)) {
      expect(found[file], file).toEqual(variants);
    }
  });

  it("variante frouxa duplicada não volta fora das fontes canônicas", () => {
    const found = scan();
    const loose = Object.entries(found)
      .filter(([, variants]) => variants.includes("loose"))
      .map(([file]) => file);
    expect(loose).toEqual([]);
  });

  it("variante estrita não volta (cliente nem Edge)", () => {
    const found = scan();
    const strict = Object.entries(found)
      .filter(([, variants]) => variants.includes("strict"))
      .map(([file]) => file);
    expect(strict).toEqual([]);
  });

  it("variante malformada não volta", () => {
    const found = scan();
    const malformed = Object.entries(found)
      .filter(([, variants]) => variants.includes("malformed"))
      .map(([file]) => file);
    expect(malformed).toEqual([]);
  });

  it("variante só-v4 não volta", () => {
    const found = scan();
    const v4 = Object.entries(found)
      .filter(([, variants]) => variants.includes("v4"))
      .map(([file]) => file);
    expect(v4).toEqual([]);
  });

  it("fontes canônicas mantêm o formato decidido e rejeitam nil/max", () => {
    for (const file of CANONICAL) {
      const text = fs.readFileSync(path.join(ROOT, file), "utf8");
      expect(text, file).toContain(VARIANTS.loose);
      expect(text, file).toContain("00000000-0000-0000-0000-000000000000");
      expect(text, file).toContain("ffffffff-ffff-ffff-ffff-ffffffffffff");
      expect(text, file).not.toContain(VARIANTS.v4);
      expect(text, file).not.toContain(VARIANTS.strict);
    }
  });
});
