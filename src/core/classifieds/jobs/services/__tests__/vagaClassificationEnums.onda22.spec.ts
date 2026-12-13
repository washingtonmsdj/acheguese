import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidVagaWrite,
  mapRowToVaga,
} from "../vagas.mapper";
import {
  assertValidVagaContrato,
  assertValidVagaModalidade,
  assertValidVagaNivel,
  normalizeVagaContrato,
  normalizeVagaModalidade,
  normalizeVagaNivel,
  VAGA_CONTRATO_CANONICAL,
  VAGA_MODALIDADE_CANONICAL,
  VAGA_NIVEL_CANONICAL,
} from "../vagaEnums";
import {
  CONTRATO_LABELS,
  MODALIDADE_LABELS,
  NIVEL_LABELS,
} from "../../types/vagas.types";

/**
 * Onda 22 — enums de classificacao (contrato/modalidade/nivel)
 * canonizados nas 3 camadas.
 * As colunas sao ENUM do Postgres e a migration 20260920004231
 * (reconcile MVP) fixou os conjuntos canonicos gravados. O banco
 * ja recusa escrita direta fora do ENUM — por isso NAO ha
 * migration nova: o buraco era o app.
 * - A uniao de tipos do app e os rotulos aceitam tambem as formas
 *   legadas/de exibicao ("clt", "Temporário", "Presencial",
 *   "Júnior", "estagiario") — e era isso que o formulario de
 *   publicacao oferecia (contratoEntries = chaves de
 *   CONTRATO_LABELS): escolher "Temporário" gravava a forma crua
 *   e o ENUM recusava com erro cru do banco.
 * - assertValidVagaWrite nem conhecia os tres campos; create e
 *   update gravavam o valor cru do chamador.
 * - A leitura publica passava a forma legada adiante sem
 *   canonizar (enumOr) e os fallbacks divergiam do admin:
 *   nivel desconhecido virava 'Pleno' no publico e 'junior' no
 *   admin pra mesma linha suja.
 * Regra unica (vagaEnums): alias conhecido vira o canonico;
 * desconhecido vira null — leitura aplica o fallback unico
 * ('CLT'/'presencial'/'junior', o que o admin ja fazia) e a
 * escrita recusa em PT e grava o canonico.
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

function enumLabelsFromMigration(typeName: string): string[] {
  const migration = readFileSync(
    "supabase/migrations/20260920004231_reconcile_vagas_runtime_mvp.sql",
    "utf8",
  );
  const match = migration.match(
    new RegExp(`CREATE TYPE public\\.${typeName} AS ENUM \\(([\\s\\S]*?)\\);`),
  );
  if (!match) throw new Error(`ENUM ${typeName} nao encontrado na migration`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

describe("vagaEnums onda22 — conjuntos canonicos sao os do ENUM vigente", () => {
  it("contrato/modalidade/nivel batem com a migration 20260920004231", () => {
    expect([...VAGA_CONTRATO_CANONICAL]).toEqual(enumLabelsFromMigration("vaga_contrato"));
    expect([...VAGA_MODALIDADE_CANONICAL]).toEqual(enumLabelsFromMigration("vaga_modalidade"));
    expect([...VAGA_NIVEL_CANONICAL]).toEqual(enumLabelsFromMigration("vaga_nivel"));
  });

  it("todo canonico tem rotulo de exibicao no sistema", () => {
    for (const value of VAGA_CONTRATO_CANONICAL) expect(CONTRATO_LABELS[value]).toBeTruthy();
    for (const value of VAGA_MODALIDADE_CANONICAL) expect(MODALIDADE_LABELS[value]).toBeTruthy();
    for (const value of VAGA_NIVEL_CANONICAL) expect(NIVEL_LABELS[value]).toBeTruthy();
  });

  it("toda chave dos rotulos (o que o formulario oferece) canoniza", () => {
    for (const key of Object.keys(CONTRATO_LABELS)) {
      expect(normalizeVagaContrato(key), `contrato ${key}`).not.toBeNull();
    }
    for (const key of Object.keys(MODALIDADE_LABELS)) {
      expect(normalizeVagaModalidade(key), `modalidade ${key}`).not.toBeNull();
    }
    for (const key of Object.keys(NIVEL_LABELS)) {
      expect(normalizeVagaNivel(key), `nivel ${key}`).not.toBeNull();
    }
  });
});

describe("vagaEnums onda22 — normalizadores", () => {
  it("canonico passa identico", () => {
    expect(normalizeVagaContrato("CLT")).toBe("CLT");
    expect(normalizeVagaContrato("estagio")).toBe("estagio");
    expect(normalizeVagaModalidade("remoto")).toBe("remoto");
    expect(normalizeVagaNivel("auxiliar")).toBe("auxiliar");
  });

  it("forma legada/de exibicao vira o canonico", () => {
    expect(normalizeVagaContrato("clt")).toBe("CLT");
    expect(normalizeVagaContrato("pj")).toBe("PJ");
    expect(normalizeVagaContrato("Temporário")).toBe("temporario");
    expect(normalizeVagaContrato("Estágio")).toBe("estagio");
    expect(normalizeVagaContrato("estagiario")).toBe("estagio");
    expect(normalizeVagaContrato("Freelance")).toBe("freelancer");
    expect(normalizeVagaModalidade("Presencial")).toBe("presencial");
    expect(normalizeVagaModalidade("Híbrido")).toBe("hibrido");
    expect(normalizeVagaModalidade("Remoto")).toBe("remoto");
    expect(normalizeVagaNivel("Júnior")).toBe("junior");
    expect(normalizeVagaNivel("Pleno")).toBe("pleno");
    expect(normalizeVagaNivel("Sênior")).toBe("senior");
    expect(normalizeVagaNivel("Especialista")).toBe("especialista");
    expect(normalizeVagaNivel("Estágio")).toBe("estagio");
  });

  it("desconhecido/vazio/nao-string vira null (ausencia), nunca outro valor", () => {
    expect(normalizeVagaContrato("cooperado")).toBeNull();
    expect(normalizeVagaContrato("")).toBeNull();
    expect(normalizeVagaContrato(null)).toBeNull();
    expect(normalizeVagaContrato(undefined)).toBeNull();
    expect(normalizeVagaContrato(42)).toBeNull();
    expect(normalizeVagaModalidade("externo")).toBeNull();
    expect(normalizeVagaNivel("trainee")).toBeNull();
  });
});

describe("vagaEnums onda22 — leitura canoniza e o fallback e unico", () => {
  it("mapper publico devolve o canonico pra forma legada", () => {
    const vaga = mapRowToVaga({
      ...base,
      contrato: "Temporário",
      modalidade: "Híbrido",
      nivel: "Sênior",
    });
    expect(vaga.contrato).toBe("temporario");
    expect(vaga.modalidade).toBe("hibrido");
    expect(vaga.nivel).toBe("senior");
  });

  it("desconhecido cai no mesmo fallback do admin (CLT/presencial/junior)", () => {
    const vaga = mapRowToVaga({
      ...base,
      contrato: "cooperado",
      modalidade: "externo",
      nivel: "trainee",
    });
    expect(vaga.contrato).toBe("CLT");
    expect(vaga.modalidade).toBe("presencial");
    expect(vaga.nivel).toBe("junior");
  });

  it("admin usa os mesmos normalizadores (sem implementacao propria)", () => {
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(admin).toContain("normalizeVagaContrato");
    expect(admin).toContain("normalizeVagaModalidade");
    expect(admin).toContain("normalizeVagaNivel");
    expect(admin).not.toContain("const VAGA_CONTRATOS");
    expect(admin).not.toContain("const VAGA_MODALIDADES");
    expect(admin).not.toContain("const VAGA_NIVEIS");
  });
});

describe("vagaEnums onda22 — escrita julga e o servico grava o canonico", () => {
  it("assertValidVagaWrite aceita canonico e alias, recusa desconhecido em PT", () => {
    expect(() =>
      assertValidVagaWrite({ contrato: "Temporário", modalidade: "Presencial", nivel: "Júnior" }),
    ).not.toThrow();
    expect(() => assertValidVagaWrite({ contrato: "cooperado" })).toThrow(/contrato/);
    expect(() => assertValidVagaWrite({ modalidade: "externo" })).toThrow(/modalidade/);
    expect(() => assertValidVagaWrite({ nivel: "trainee" })).toThrow(/nivel/);
    expect(() => assertValidVagaWrite({})).not.toThrow();
    expect(() => assertValidVagaWrite({ contrato: null })).not.toThrow();
  });

  it("asserts individuais seguem o mesmo contrato", () => {
    expect(() => assertValidVagaContrato("clt")).not.toThrow();
    expect(() => assertValidVagaContrato("cooperado")).toThrow();
    expect(() => assertValidVagaModalidade(undefined)).not.toThrow();
    expect(() => assertValidVagaNivel("master")).toThrow();
  });

  it("create e update do servico gravam normalizeVaga* (fiacao travada)", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain("normalizeVagaContrato(vagaData.contrato)");
    expect(service).toContain("normalizeVagaModalidade(vagaData.modalidade)");
    expect(service).toContain("normalizeVagaNivel(vagaData.nivel)");
    expect(service).toContain("normalizeVagaContrato(updates.contrato)");
    expect(service).toContain("normalizeVagaModalidade(updates.modalidade)");
    expect(service).toContain("normalizeVagaNivel(updates.nivel)");
    expect(service).not.toContain("contrato: vagaData.contrato,");
    expect(service).not.toContain("dbRow.contrato = updates.contrato;");
  });
});
