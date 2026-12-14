import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isVagaActive, canApplyToVaga } from "../../types/vagas.types";
import {
  assertValidVagaWrite,
  mapRowToCandidatura,
  mapRowToVaga,
  mergeVagaSalaryWrite,
  type VagaSalaryWrite,
} from "../vagas.mapper";
import type { VagaSalaryMode } from "../../types/vagas.types";

const base = { id: "1", slug: "vaga", titulo: "Vaga", descricao: "d" };

describe("vagas.mapper fail-closed", () => {
  it("status ausente/nulo/desconhecido nunca vira published", () => {
    for (const status of [undefined, null, "", "publicada", "active", 42]) {
      const vaga = mapRowToVaga({ ...base, status });
      expect(vaga.status).toBe("draft");
      expect(isVagaActive(vaga)).toBe(false);
      expect(canApplyToVaga(vaga)).toBe(false);
    }
  });

  it("status válido é preservado, inclusive published", () => {
    expect(mapRowToVaga({ ...base, status: "published" }).status).toBe("published");
    expect(mapRowToVaga({ ...base, status: "paused" }).status).toBe("paused");
    expect(mapRowToVaga({ ...base, status: "removed" }).status).toBe("removed");
  });

  it("destaque/canal/urgência desconhecidos não inventam benefício nem link externo", () => {
    const vaga = mapRowToVaga({
      ...base,
      status: "published",
      highlight_type: "super-patrocinada",
      application_channel: "telegram",
      urgencia: "urgentissima",
      salary_mode: "milhoes",
    });
    expect(vaga.highlightType).toBe("none");
    expect(vaga.applicationChannel).toBe("internal");
    expect(vaga.urgencia).toBe("normal");
    expect(vaga.salaryMode).toBe("a_combinar");
  });

  it("salário negativo/NaN/Infinity some; válido fica", () => {
    const vaga = mapRowToVaga({
      ...base,
      salario_min: -100,
      salario_max: Number.NaN,
    });
    expect(vaga.salarioMin).toBeUndefined();
    expect(vaga.salarioMax).toBeUndefined();
    const ok = mapRowToVaga({ ...base, salario_min: 1500, salario_max: 2500 });
    expect(ok.salarioMin).toBe(1500);
    expect(ok.salarioMax).toBe(2500);
  });

  it("contadores inválidos caem no piso, quantidade nunca zero/negativa", () => {
    const vaga = mapRowToVaga({
      ...base,
      vagas_quantidade: 0,
      view_count: -5,
      application_count: Number.POSITIVE_INFINITY,
    });
    expect(vaga.vagasQuantidade).toBe(1);
    expect(vaga.viewCount).toBe(0);
    expect(vaga.applicationCount).toBe(0);
  });

  it("candidatura sem status válido é erro explícito, não pending inventado", () => {
    expect(() => mapRowToCandidatura({ id: "1" })).toThrow(/status is invalid/);
    expect(() => mapRowToCandidatura({ id: "1", status: "contratado" })).toThrow(
      /status is invalid/,
    );
    expect(mapRowToCandidatura({ id: "1", status: "hired" }).status).toBe("hired");
  });
  it("escrita: salario/quantidade sujos nao gravam; valido e ausente passam", () => {
    for (const bad of [
      { salarioMin: -1 }, { salarioMax: Number.NaN },
      { salarioMin: Number.POSITIVE_INFINITY },
      { salarioMin: 3000, salarioMax: 2000 },
      { vagasQuantidade: 0 }, { vagasQuantidade: -2 },
      { vagasQuantidade: 1.5 }, { vagasQuantidade: Number.NaN },
    ]) expect(() => assertValidVagaWrite(bad)).toThrow(/invalid/);
    expect(() => assertValidVagaWrite({})).not.toThrow();
    expect(() => assertValidVagaWrite({ salarioMin: null, salarioMax: null })).not.toThrow();
    expect(() => assertValidVagaWrite({ salarioMin: 1500, salarioMax: 1500, vagasQuantidade: 3 })).not.toThrow();
    expect(() => assertValidVagaWrite({ salarioMax: 2000 })).not.toThrow();
  });
  it("escrita completa: modo sem salario (ou a_combinar com salario) nao grava", () => {
    const complete = { completeSalary: true } as const;
    const badWrites: VagaSalaryWrite[] = [
      { salaryMode: "fixed" }, { salaryMode: "fixed", salarioMin: null },
      { salaryMode: "fixed", salarioMin: 1500, salarioMax: 2000 },
      { salaryMode: "range", salarioMin: 1500 },
      { salaryMode: "range", salarioMax: 2000 },
      { salaryMode: "a_combinar", salarioMin: 1500 },
      // modo fora do ENUM: entrada suja intencional, cast estreito no campo
      { salaryMode: "milhoes" as unknown as VagaSalaryMode, salarioMin: 1500 },
    ];
    for (const bad of badWrites)
      expect(() => assertValidVagaWrite(bad, complete)).toThrow(/invalid|exige|nao grava/);
    expect(() => assertValidVagaWrite({ salaryMode: "fixed", salarioMin: 1500, salarioMax: 1500 }, complete)).not.toThrow();
    expect(() => assertValidVagaWrite({ salaryMode: "range", salarioMin: 1500, salarioMax: 2500 }, complete)).not.toThrow();
    expect(() => assertValidVagaWrite({ salaryMode: "a_combinar" }, complete)).not.toThrow();
    // Parcial sozinho nao julga modo: quem funde com o gravado e o merge.
    expect(() => assertValidVagaWrite({ salaryMode: "fixed" })).not.toThrow();
  });
  it("update parcial funde com o gravado: faixa invertida entre lados nao grava", () => {
    const current = { salary_mode: "range", salario_min: 1500, salario_max: 2500 };
    expect(() => mergeVagaSalaryWrite(current, { salarioMin: 3000 })).toThrow(/invalida/);
    expect(() => mergeVagaSalaryWrite(current, { salarioMax: 1000 })).toThrow(/invalida/);
    expect(mergeVagaSalaryWrite(current, { salarioMin: 2000 })).toEqual({
      salaryMode: "range", salarioMin: 2000, salarioMax: 2500,
    });
    // Trocar o modo sem salario compativel nao grava; a_combinar limpa.
    expect(() => mergeVagaSalaryWrite(
      { salary_mode: "a_combinar", salario_min: null, salario_max: null },
      { salaryMode: "fixed" },
    )).toThrow(/exige/);
    expect(mergeVagaSalaryWrite(current, { salaryMode: "a_combinar" })).toEqual({
      salaryMode: "a_combinar", salarioMin: null, salarioMax: null,
    });
    // Salario solto em vaga a_combinar exige declarar o modo.
    expect(() => mergeVagaSalaryWrite(
      { salary_mode: "a_combinar", salario_min: null, salario_max: null },
      { salarioMin: 1500 },
    )).toThrow(/nao grava/);
  });
});

describe("vagas salario trava banco (onda 8)", () => {
  const migration = readFileSync(
    resolve(
      process.cwd(),
      "supabase/migrations/20261212610000_vagas_salary_mode_range_checks.sql",
    ),
    "utf8",
  );

  it("banco tem as CHECKs de salario/modo/quantidade como NOT VALID", () => {
    expect(migration).toContain("vagas_salario_valores_validos");
    expect(migration).toContain("vagas_salario_faixa_coerente");
    expect(migration).toContain("salario_min <= salario_max");
    expect(migration).toContain("vagas_salario_modo_coerente");
    expect(migration).toContain("salary_mode = 'a_combinar' AND salario_min IS NULL AND salario_max IS NULL");
    expect(migration).toContain("salary_mode = 'range' AND salario_min IS NOT NULL AND salario_max IS NOT NULL");
    expect(migration).toContain("vagas_quantidade_positiva");
    expect(migration).toContain("vagas_quantidade >= 1");
    expect(migration.match(/\) NOT VALID/g)?.length).toBe(4);
  });

  it("CHECK de modo espelha a coerencia completa do assertValidVagaWrite", () => {
    // fixed sem salario e a_combinar com salario sao recusados nas duas camadas.
    expect(migration).toContain("salary_mode = 'fixed' AND salario_min IS NOT NULL");
    expect(() => assertValidVagaWrite({ salaryMode: "fixed" }, { completeSalary: true })).toThrow(/exige/);
    expect(() => assertValidVagaWrite(
      { salaryMode: "a_combinar", salarioMin: 1500 },
      { completeSalary: true },
    )).toThrow(/nao grava/);
  });
});
