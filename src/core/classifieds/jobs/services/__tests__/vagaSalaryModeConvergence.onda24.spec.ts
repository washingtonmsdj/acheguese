import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidVagaWrite,
  mapRowToVaga,
  mergeVagaSalaryWrite,
} from "../vagas.mapper";
import {
  assertValidVagaSalaryMode,
  normalizeVagaSalaryMode,
  VAGA_SALARY_MODE_CANONICAL,
} from "../vagaEnums";
import type { VagaSalaryMode } from "../../types/vagas.types";

/**
 * Onda 24 — salaryMode convergido pra implementacao unica de
 * vagaEnums (era o candidato registrado na onda 23).
 * A coluna salary_mode e o ENUM Postgres vaga_salary_mode:
 * nasceu em 20260416180000 com (fixed, range, a_combinar) e o
 * G5 20260830131902 o recriou com exatamente os mesmos 3
 * rotulos. O banco ja recusa escrita direta fora do ENUM —
 * por isso NAO ha migration nova: o defeito era de
 * organizacao, nao de portao.
 * - Ate a onda 23, os outros sete enums da vaga ja tinham
 *   convergido pra vagaEnums (ondas 22/23), mas o modo salarial
 *   seguia numa copia local do mapper (SALARY_MODES) usada
 *   pela leitura, pelo merge de update e pelo portao de
 *   escrita — e o VagasService gravava salary_mode cru no
 *   create/update, sem o normalizador que os demais campos
 *   usam.
 * - Como os quatro da onda 23, o modo salarial NAO tem forma
 *   legada/de exibicao: a uniao VagaSalaryMode e exatamente o
 *   conjunto do ENUM — o normalizador e a identidade no
 *   conjunto e null fora dele.
 * - Fallbacks de leitura preservados byte a byte: modo
 *   desconhecido/ausente cai pra 'a_combinar' no mapper e no
 *   merge de update parcial.
 */

const base = {
  id: "v1",
  slug: "ajudante-de-pedreiro-oficina-do-ze-m3k9x2ab",
  titulo: "Ajudante",
  empresa_nome: "Oficina",
  owner_profile_id: "p1",
  location_id: "l1",
  categoria: "servicos",
  status: "published",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

describe("vagaEnums onda24 — conjunto canonico e o do ENUM vigente", () => {
  it("salary_mode bate com o G5 20260830131902 (ENUM vigente)", () => {
    const migration = readFileSync(
      "supabase/migrations/20260830131902_repair_malformed_vaga_enums_g5.sql",
      "utf8",
    );
    const match = migration.match(
      /CREATE TYPE public\.vaga_salary_mode AS ENUM \(([\s\S]*?)\);/,
    );
    if (!match) throw new Error("ENUM vaga_salary_mode nao encontrado no G5");
    const labels = [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect([...VAGA_SALARY_MODE_CANONICAL]).toEqual(labels);
  });

  it("salary_mode bate com a criacao de 20260416180000", () => {
    const created = readFileSync(
      "supabase/migrations/20260416180000_fix_vagas_types.sql",
      "utf8",
    );
    expect(created).toContain(
      "create_enum_if_not_exists('vaga_salary_mode', ARRAY['fixed','range','a_combinar'])",
    );
    expect([...VAGA_SALARY_MODE_CANONICAL]).toEqual([
      "fixed",
      "range",
      "a_combinar",
    ]);
  });

  it("conjunto canonico e exatamente a uniao VagaSalaryMode dos tipos", () => {
    const types = readFileSync(
      "src/core/classifieds/jobs/types/vagas.types.ts",
      "utf8",
    );
    const match = types.match(
      /export type VagaSalaryMode =([\s\S]*?);/,
    );
    if (!match) throw new Error("uniao VagaSalaryMode nao encontrada");
    const members = [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect([...VAGA_SALARY_MODE_CANONICAL].sort()).toEqual(members.sort());
  });
});

describe("vagaEnums onda24 — normalizador (sem alias: identidade ou null)", () => {
  it("canonico passa identico", () => {
    for (const value of VAGA_SALARY_MODE_CANONICAL) {
      expect(normalizeVagaSalaryMode(value)).toBe(value);
    }
  });

  it("forma de exibicao/caixa/desconhecido NAO canoniza", () => {
    expect(normalizeVagaSalaryMode("Fixed")).toBeNull();
    expect(normalizeVagaSalaryMode("FIXO")).toBeNull();
    expect(normalizeVagaSalaryMode("a combinar")).toBeNull();
    expect(normalizeVagaSalaryMode("faixa")).toBeNull();
    expect(normalizeVagaSalaryMode("milhoes")).toBeNull();
  });

  it("vazio/nao-string vira null", () => {
    expect(normalizeVagaSalaryMode("")).toBeNull();
    expect(normalizeVagaSalaryMode(null)).toBeNull();
    expect(normalizeVagaSalaryMode(undefined)).toBeNull();
    expect(normalizeVagaSalaryMode(42)).toBeNull();
    expect(normalizeVagaSalaryMode({})).toBeNull();
  });
});

describe("vagaEnums onda24 — leitura e merge com o fallback de sempre", () => {
  it("mapper publico devolve o canonico", () => {
    expect(mapRowToVaga({ ...base, salary_mode: "fixed" }).salaryMode).toBe(
      "fixed",
    );
    expect(mapRowToVaga({ ...base, salary_mode: "range" }).salaryMode).toBe(
      "range",
    );
  });

  it("desconhecido/ausente cai pra 'a_combinar'", () => {
    expect(mapRowToVaga({ ...base, salary_mode: "milhoes" }).salaryMode).toBe(
      "a_combinar",
    );
    expect(mapRowToVaga({ ...base, salary_mode: 123 }).salaryMode).toBe(
      "a_combinar",
    );
    expect(mapRowToVaga({ ...base }).salaryMode).toBe("a_combinar");
  });

  it("merge de update usa o mesmo normalizador pro modo gravado", () => {
    expect(
      mergeVagaSalaryWrite(
        { salary_mode: "range", salario_min: 1500, salario_max: 2500 },
        {},
      ),
    ).toEqual({ salaryMode: "range", salarioMin: 1500, salarioMax: 2500 });
    // modo gravado sujo nao atravessa o merge: cai pro fallback
    expect(
      mergeVagaSalaryWrite(
        { salary_mode: "milhoes", salario_min: null, salario_max: null },
        {},
      ),
    ).toEqual({ salaryMode: "a_combinar", salarioMin: null, salarioMax: null });
  });
});

describe("vagaEnums onda24 — escrita julga antes de gravar", () => {
  it("assertValidVagaWrite aceita canonico, recusa fora do conjunto em PT", () => {
    expect(() =>
      assertValidVagaWrite({ salaryMode: "fixed", salarioMin: 1500, salarioMax: 1500 }),
    ).not.toThrow();
    expect(() => assertValidVagaWrite({ salaryMode: "milhoes" as unknown as VagaSalaryMode })).toThrow(
      /modo salarial/,
    );
    expect(() => assertValidVagaWrite({ salaryMode: "Fixed" as unknown as VagaSalaryMode })).toThrow(
      /modo salarial/,
    );
    expect(() => assertValidVagaWrite({})).not.toThrow();
    expect(() => assertValidVagaWrite({ salaryMode: null })).not.toThrow();
  });

  it("coerencia modo x salario (completeSalary) segue julgando pelo canonico", () => {
    const complete = { completeSalary: true } as const;
    expect(() =>
      assertValidVagaWrite({ salaryMode: "range", salarioMin: 1500, salarioMax: 2500 }, complete),
    ).not.toThrow();
    expect(() =>
      assertValidVagaWrite({ salaryMode: "a_combinar", salarioMin: 1500 }, complete),
    ).toThrow(/a combinar/);
    expect(() =>
      assertValidVagaWrite(
        { salaryMode: "milhoes" as unknown as VagaSalaryMode, salarioMin: 1500 },
        complete,
      ),
    ).toThrow(/modo salarial/);
  });

  it("assert individual segue o mesmo contrato", () => {
    expect(() => assertValidVagaSalaryMode("range")).not.toThrow();
    expect(() => assertValidVagaSalaryMode("milhoes")).toThrow();
    expect(() => assertValidVagaSalaryMode(undefined)).not.toThrow();
    expect(() => assertValidVagaSalaryMode(null)).not.toThrow();
  });
});

describe("vagaEnums onda24 — convergencia travada (sem copia local)", () => {
  it("mapper nao tem mais SALARY_MODES nem enumOr e usa vagaEnums", () => {
    const mapper = readFileSync(
      "src/core/classifieds/jobs/services/vagas.mapper.ts",
      "utf8",
    );
    expect(mapper).not.toContain("const SALARY_MODES");
    expect(mapper).not.toContain("function enumOr");
    expect(mapper).toContain("normalizeVagaSalaryMode(raw.salary_mode)");
    expect(mapper).toContain("normalizeVagaSalaryMode(current.salary_mode)");
    expect(mapper).toContain("assertValidVagaSalaryMode(input.salaryMode)");
  });

  it("create e update do servico gravam normalizeVagaSalaryMode (fiacao travada)", () => {
    const service = readFileSync(
      "src/core/classifieds/jobs/services/VagasService.ts",
      "utf8",
    );
    expect(service).toContain(
      "normalizeVagaSalaryMode(vagaData.salaryMode)",
    );
    expect(service).toContain(
      "normalizeVagaSalaryMode(updates.salaryMode)",
    );
    expect(service).not.toContain("salary_mode: vagaData.salaryMode,");
    expect(service).not.toContain("dbRow.salary_mode = updates.salaryMode;");
  });
});
