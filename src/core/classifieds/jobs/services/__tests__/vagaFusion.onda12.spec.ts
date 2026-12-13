import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidVagaWrite,
  mapRowToCandidatura,
  mapRowToVaga,
  mergeVagaSalaryWrite,
} from "../vagas.mapper";

/**
 * Onda 12 — fusao dos contratos das lanes classificados x vagas.
 * Antes: dois VagasService divergentes (mapper extraido x mapper inline)
 * e dois conjuntos de CHECKs de salario sobrepostos no banco. Depois:
 * mapper unico (vagas.mapper.ts) delegando salario/quantidade/expiracao
 * pros contratos puros, escrita unica e conjunto unico de CHECKs.
 */

const base = {
  id: "v1",
  slug: "ajudante",
  titulo: "Ajudante",
  empresa_nome: "Oficina",
  owner_profile_id: "p1",
  location_id: "l1",
  categoria: "servicos",
  status: "published",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("vagaFusion onda12 — mapper unico, contratos das duas lanes", () => {
  it("status desconhecido cai pra draft (classificados), nunca published (vagas inline)", () => {
    expect(mapRowToVaga({ ...base, status: "qualquer" }).status).toBe("draft");
    expect(mapRowToVaga({ ...base, status: "published" }).status).toBe("published");
  });

  it("salario fracionario some (centavos inteiros, contrato da lane vagas)", () => {
    const vaga = mapRowToVaga({ ...base, salario_min: 1500.5, salario_max: 2500 });
    expect(vaga.salarioMin).toBeUndefined();
    expect(vaga.salarioMax).toBe(2500);
  });

  it("faixa invertida descarta o max e mantem o min como 'a partir de'", () => {
    const vaga = mapRowToVaga({ ...base, salario_min: 3000, salario_max: 2000 });
    expect(vaga.salarioMin).toBe(3000);
    expect(vaga.salarioMax).toBeUndefined();
  });

  it("salario_texto em branco some e texto longo e cortado no teto", () => {
    expect(mapRowToVaga({ ...base, salario_texto: "   " }).salarioTexto).toBeUndefined();
    expect(mapRowToVaga({ ...base, salario_texto: "x".repeat(200) }).salarioTexto).toHaveLength(120);
  });

  it("quantidade fracionaria cai pra 1 (nao arredonda pra 2)", () => {
    expect(mapRowToVaga({ ...base, vagas_quantidade: 2.5 }).vagasQuantidade).toBe(1);
    expect(mapRowToVaga({ ...base, vagas_quantidade: 3 }).vagasQuantidade).toBe(3);
  });

  it("expires_at invalido vira ausencia, nunca Invalid Date", () => {
    expect(mapRowToVaga({ ...base, expires_at: "nao-e-data" }).expiresAt).toBeUndefined();
    expect(
      mapRowToVaga({ ...base, expires_at: "2027-01-01T00:00:00Z" }).expiresAt,
    ).toBeInstanceOf(Date);
  });

  it("candidatura com status desconhecido e erro explicito, nao fallback", () => {
    expect(() =>
      mapRowToCandidatura({ id: "c1", vaga_id: "v1", status: "sumiu" }),
    ).toThrow(/invalid/);
    expect(
      mapRowToCandidatura({ id: "c1", vaga_id: "v1", status: "pending" }).status,
    ).toBe("pending");
  });

  it("escrita: quantidade usa a implementacao unica (mesma mensagem)", () => {
    expect(() => assertValidVagaWrite({ vagasQuantidade: 2.5 })).toThrow(
      "Quantidade de vagas e invalida.",
    );
    expect(() => assertValidVagaWrite({ vagasQuantidade: 2 })).not.toThrow();
  });

  it("merge le o gravado pelo contrato de centavos (fracionario legado = ausencia)", () => {
    const current = { salary_mode: "range", salario_min: 1500.5, salario_max: 2500 };
    expect(() => mergeVagaSalaryWrite(current, {})).toThrow(/faixa salarial/);
    const ok = mergeVagaSalaryWrite(
      { salary_mode: "range", salario_min: 1500, salario_max: 2500 },
      { salarioMin: 2000 },
    );
    expect(ok).toEqual({ salaryMode: "range", salarioMin: 2000, salarioMax: 2500 });
  });
});

describe("vagaFusion onda12 — fiacao e banco sem duplicacao", () => {
  it("VagasService usa o mapper unico e nao tem mapper inline", () => {
    const service = readFileSync(
      "src/core/classifieds/jobs/services/VagasService.ts",
      "utf8",
    );
    expect(service).toContain("from './vagas.mapper'");
    expect(service).not.toContain("function mapRowToVaga");
    expect(service).not.toContain("function mapRowToCandidatura");
  });

  it("nenhuma migration recria as CHECKs aposentadas na fusao", () => {
    const dir = "supabase/migrations";
    for (const file of [
      "20261212610000_vagas_salary_mode_range_checks.sql",
      "20261212611000_vagas_salary_checks_not_valid.sql",
      "20261212612000_vagas_salary_validate_constraints.sql",
      "20261212613000_vagas_expiry_check_not_valid.sql",
      "20261212614000_vagas_quantity_expiry_validate_constraints.sql",
      "20261212615000_vagas_salary_mode_validate_constraints.sql",
    ]) {
      const sql = readFileSync(`${dir}/${file}`, "utf8");
      for (const retired of [
        "vagas_salario_min_nonnegative",
        "vagas_salario_max_nonnegative",
        "vagas_salario_range_ordered",
      ]) {
        expect(sql).not.toContain(`ADD CONSTRAINT ${retired}`);
        expect(sql).not.toContain(`VALIDATE CONSTRAINT ${retired}`);
      }
    }
    const notValid = readFileSync(
      `${dir}/20261212610000_vagas_salary_mode_range_checks.sql`,
      "utf8",
    );
    // conjunto unico de salario: valores/faixa/modo/quantidade numa so migration
    for (const name of [
      "vagas_salario_valores_validos",
      "vagas_salario_faixa_coerente",
      "vagas_salario_modo_coerente",
      "vagas_quantidade_positiva",
    ]) {
      expect(notValid).toContain(`ADD CONSTRAINT ${name}`);
    }
  });
});
