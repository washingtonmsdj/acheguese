import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SALARY_MODE_CONSTRAINTS = [
  "vagas_salario_valores_validos",
  "vagas_salario_faixa_coerente",
  "vagas_salario_modo_coerente",
] as const;

describe("vagas onda11 — ciclo VALIDATE das CHECKs salariais de classificados", () => {
  it("VALIDATE fail-closed cobre exatamente as 3 CHECKs da onda 8 de classificados", () => {
    const validate = readFileSync(
      "supabase/migrations/20261212615000_vagas_salary_mode_validate_constraints.sql",
      "utf8",
    );
    for (const name of SALARY_MODE_CONSTRAINTS) {
      expect(validate).toContain(name);
    }
    // quantidade ja foi validada na onda 10 — nao pode ser validada de novo aqui
    expect(validate).not.toContain("vagas_quantidade_positiva',");
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("VAGAS_SALARY_MODE_VALIDATE_BLOCKED: constraint ausente");
    expect(validate).toContain("VAGAS_SALARY_MODE_VALIDATE_BLOCKED: historico viola a constraint");
    expect(validate).toContain("convalidated");
    // pre-requisito declarado: a migration NOT VALID de classificados vem antes
    expect(validate).toContain("20261212200000");
  });

  it("auditoria somente-leitura cobre as 3 constraints com a negacao exata de cada CHECK", () => {
    const audit = readFileSync(
      "tools/supabase/audit-vagas-salary-mode-constraints.sql",
      "utf8",
    );
    for (const name of SALARY_MODE_CONSTRAINTS) {
      expect(audit).toContain(name);
    }
    // valores: CHECK pede min/max >= 0 quando presentes; violacao e um deles < 0
    expect(audit).toContain("salario_min < 0 OR salario_max < 0");
    // faixa: CHECK pede min <= max quando ambos presentes; violacao e min > max
    expect(audit).toContain("salario_min > salario_max");
    // modo: os tres modos e suas exigencias aparecem na negacao
    expect(audit).toContain("salary_mode = 'a_combinar' AND salario_min IS NULL AND salario_max IS NULL");
    expect(audit).toContain("salary_mode = 'fixed' AND salario_min IS NOT NULL");
    expect(audit).toContain("salario_max IS NULL OR salario_max = salario_min");
    expect(audit).toContain("salary_mode = 'range' AND salario_min IS NOT NULL AND salario_max IS NOT NULL");
    expect(audit).toContain("WHERE NOT (");
    expect(audit).not.toMatch(/insert|update|delete/i);
  });

  it("sem sobreposicao com os ciclos ja fechados (ondas 9 e 10)", () => {
    const validate = readFileSync(
      "supabase/migrations/20261212615000_vagas_salary_mode_validate_constraints.sql",
      "utf8",
    );
    // conjunto proprio da onda 9 tem VALIDATE proprio (20261212220000)
    for (const own of [
      "vagas_salario_min_nonnegative",
      "vagas_salario_max_nonnegative",
      "vagas_salario_range_ordered",
      "vagas_salario_texto_nonblank",
      "vagas_expires_at_after_created_at",
    ]) {
      expect(validate).not.toContain(own);
    }
  });
});
