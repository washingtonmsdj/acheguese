import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MAX_SALARIO_TEXTO_LENGTH,
  sanitizeSalarioTexto,
  sanitizeSalaryCents,
  sanitizeSalaryRange,
} from "../vagaSalary";
import { formatSalary, type Vaga } from "../../types/vagas.types";

describe("vagaSalary onda9 — centavos fail-closed", () => {
  it("aceita inteiro >= 0 e recusa negativo, NaN, fracionario e nao-numero", () => {
    expect(sanitizeSalaryCents(250000)).toBe(250000);
    expect(sanitizeSalaryCents(0)).toBe(0);
    expect(sanitizeSalaryCents(-1)).toBeUndefined();
    expect(sanitizeSalaryCents(Number.NaN)).toBeUndefined();
    expect(sanitizeSalaryCents(1500.5)).toBeUndefined();
    expect(sanitizeSalaryCents("2500")).toBeUndefined();
    expect(sanitizeSalaryCents(null)).toBeUndefined();
  });

  it("faixa invertida descarta o max em vez de exibir intervalo falso", () => {
    expect(sanitizeSalaryRange(300000, 200000)).toEqual({
      salarioMin: 300000,
      salarioMax: undefined,
    });
    expect(sanitizeSalaryRange(200000, 300000)).toEqual({
      salarioMin: 200000,
      salarioMax: 300000,
    });
    expect(sanitizeSalaryRange(-5, -1)).toEqual({
      salarioMin: undefined,
      salarioMax: undefined,
    });
  });
});

describe("vagaSalary onda9 — salarioTexto", () => {
  it("trim, vazio vira ausencia e teto de 120 caracteres", () => {
    expect(sanitizeSalarioTexto("  R$ 2.500 + comissao  ")).toBe("R$ 2.500 + comissao");
    expect(sanitizeSalarioTexto("   ")).toBeUndefined();
    expect(sanitizeSalarioTexto("")).toBeUndefined();
    expect(sanitizeSalarioTexto(42)).toBeUndefined();
    expect(sanitizeSalarioTexto("x".repeat(500))).toHaveLength(MAX_SALARIO_TEXTO_LENGTH);
  });

  it("formatSalary ignora texto em branco e cai pra faixa numerica", () => {
    const vaga = {
      salarioTexto: "   ",
      salaryMode: "range",
      salarioMin: 200000,
      salarioMax: 300000,
    } as Vaga;
    expect(formatSalary(vaga)).not.toBe("   ");
    expect(formatSalary(vaga)).toContain("2.000");
  });
});

describe("vagaSalary onda9 — fiacao e banco", () => {
  it("servicos publico e admin usam o saneador unico", () => {
    // Fusao onda 12: a leitura publica vive no mapper unico
    // (vagas.mapper.ts, usado pelo VagasService); o admin segue com o
    // mapper proprio sobre os mesmos saneadores.
    const pub = readFileSync("src/core/classifieds/jobs/services/vagas.mapper.ts", "utf8");
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(pub).toContain("sanitizeSalaryRange(raw.salario_min, raw.salario_max)");
    expect(pub).toContain("sanitizeSalarioTexto(raw.salario_texto)");
    expect(admin).toContain("sanitizeSalaryRange(row.salario_min, row.salario_max)");
    expect(admin).toContain("sanitizeSalarioTexto(row.salario_texto)");
  });

  it("migrations NOT VALID + VALIDATE e auditoria cobrem a constraint restante", () => {
    const notValid = readFileSync(
      "supabase/migrations/20261212611000_vagas_salary_checks_not_valid.sql",
      "utf8",
    );
    const validate = readFileSync(
      "supabase/migrations/20261212612000_vagas_salary_validate_constraints.sql",
      "utf8",
    );
    const audit = readFileSync("tools/supabase/audit-vagas-salary-constraints.sql", "utf8");
    // Fusao onda 12: valores/faixa foram aposentados aqui (duplicavam
    // vagas_salario_valores_validos/vagas_salario_faixa_coerente da
    // 20261212200000); restou so a constraint exclusiva desta lane.
    for (const name of ["vagas_salario_texto_nonblank"]) {
      expect(notValid).toContain(name);
      expect(validate).toContain(name);
      expect(audit).toContain(name);
    }
    for (const retired of [
      "vagas_salario_min_nonnegative",
      "vagas_salario_max_nonnegative",
      "vagas_salario_range_ordered",
    ]) {
      expect(notValid).not.toContain(`ADD CONSTRAINT ${retired}`);
      expect(validate).not.toContain(retired);
    }
    expect(notValid.match(/\) NOT VALID;/g)).toHaveLength(1);
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("VAGAS_SALARY_VALIDATE_BLOCKED");
    expect(audit).not.toMatch(/insert|update|delete/i);
  });
});
