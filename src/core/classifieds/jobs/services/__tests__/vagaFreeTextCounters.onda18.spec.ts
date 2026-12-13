import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidVagaWrite,
  mapRowToCandidatura,
  mapRowToVaga,
} from "../vagas.mapper";
import {
  assertValidVagaOptionalText,
  assertValidVagaRequiredText,
  sanitizeVagaOptionalText,
  sanitizeVagaRequiredText,
  VAGA_DESCRICAO_MAX_LENGTH,
  VAGA_INSTRUCOES_MAX_LENGTH,
  VAGA_JORNADA_MAX_LENGTH,
  VAGA_MENSAGEM_MAX_LENGTH,
  VAGA_RESPOSTA_MAX_LENGTH,
  VAGA_RESUMO_MAX_LENGTH,
  VAGA_TITULO_MAX_LENGTH,
} from "../vagaQuantityExpiry";

/**
 * Onda 18 — textos livres da vaga/candidatura com teto e trim, e
 * contadores (view_count/application_count/share_count) com CHECK
 * >= 0 no banco.
 * Os textos passavam crus nos dois mappers: titulo/descricao com
 * String(...) (numero virava "123", objeto "[object Object]"),
 * resumo/jornada/instrucoes/mensagem/resposta so com typeof string —
 * sem trim (branco virava texto) e sem teto (string gigante persistia
 * por escrita direta e renderizava inteira). As colunas nasceram TEXT
 * sem limite e os contadores INTEGER DEFAULT 0 sem CHECK nenhuma.
 * Tetos do proprio sistema: titulo 120 / descricao 3000
 * (JOB_FORM_LIMITS), resumo 200 (tipo documenta 150-200), demais
 * textos 1000 (MAX_REPORT_DESCRIPTION do modulo).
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
  updated_at: "2026-01-02T00:00:00Z",
};

const candidaturaBase = {
  id: "c1",
  vaga_id: "v1",
  candidato_profile_id: "p1",
  status: "pending",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

describe("vagaFreeTextCounters onda18 — leitura (mapper unico)", () => {
  it("titulo/descricao: trim, teto do formulario e tipo errado vira vazio", () => {
    const vaga = mapRowToVaga({
      ...base,
      titulo: "  Ajudante de oficina  ",
      descricao: "  Descricao da vaga. ",
    });
    expect(vaga.titulo).toBe("Ajudante de oficina");
    expect(vaga.descricao).toBe("Descricao da vaga.");
    expect(mapRowToVaga({ ...base, titulo: "x".repeat(300) }).titulo).toHaveLength(VAGA_TITULO_MAX_LENGTH);
    expect(
      mapRowToVaga({ ...base, descricao: "y".repeat(5000) }).descricao,
    ).toHaveLength(VAGA_DESCRICAO_MAX_LENGTH);
    expect(mapRowToVaga({ ...base, titulo: 123 }).titulo).toBe("");
    expect(mapRowToVaga({ ...base, titulo: { texto: "x" } }).titulo).toBe("");
    expect(mapRowToVaga({ ...base, descricao: null }).descricao).toBe("");
  });

  it("resumo/jornada/instrucoes: trim, branco vira ausencia e teto corta", () => {
    const vaga = mapRowToVaga({
      ...base,
      resumo: "  Resumo curto  ",
      jornada_descricao: "   ",
      application_instructions: "Envie o curriculo",
    });
    expect(vaga.resumo).toBe("Resumo curto");
    expect(vaga.jornadaDescricao).toBeUndefined();
    expect(vaga.applicationInstructions).toBe("Envie o curriculo");
    expect(mapRowToVaga({ ...base, resumo: "r".repeat(500) }).resumo).toHaveLength(VAGA_RESUMO_MAX_LENGTH);
    expect(
      mapRowToVaga({ ...base, jornada_descricao: "j".repeat(1500) }).jornadaDescricao,
    ).toHaveLength(VAGA_JORNADA_MAX_LENGTH);
    expect(
      mapRowToVaga({ ...base, application_instructions: "i".repeat(1500) }).applicationInstructions,
    ).toHaveLength(VAGA_INSTRUCOES_MAX_LENGTH);
    expect(mapRowToVaga({ ...base, resumo: 42 }).resumo).toBeUndefined();
  });

  it("candidatura: mensagem/resposta com trim e teto; branco vira ausencia", () => {
    const candidatura = mapRowToCandidatura({
      ...candidaturaBase,
      mensagem: "  Tenho experiencia  ",
      resposta_empresa: "m".repeat(1200),
    });
    expect(candidatura.mensagem).toBe("Tenho experiencia");
    expect(candidatura.respostaEmpresa).toHaveLength(VAGA_RESPOSTA_MAX_LENGTH);
    expect(
      mapRowToCandidatura({ ...candidaturaBase, mensagem: "z".repeat(1500) }).mensagem,
    ).toHaveLength(VAGA_MENSAGEM_MAX_LENGTH);
    expect(mapRowToCandidatura({ ...candidaturaBase, mensagem: "   " }).mensagem).toBeUndefined();
    expect(mapRowToCandidatura({ ...candidaturaBase, resposta_empresa: 7 }).respostaEmpresa).toBeUndefined();
  });

  it("contadores: negativo/NaN/texto viram 0, fracionario cai pro inteiro, valido fica", () => {
    const vaga = mapRowToVaga({
      ...base,
      view_count: -3,
      application_count: Number.NaN,
      share_count: 7.9,
    });
    expect(vaga.viewCount).toBe(0);
    expect(vaga.applicationCount).toBe(0);
    expect(vaga.shareCount).toBe(7);
    const ok = mapRowToVaga({ ...base, view_count: 42, application_count: "10", share_count: null });
    expect(ok.viewCount).toBe(42);
    expect(ok.applicationCount).toBe(0);
    expect(ok.shareCount).toBe(0);
  });

  it("puros: required corta no teto; optional devolve undefined pro sujo", () => {
    expect(sanitizeVagaRequiredText("  abc  ", 120)).toBe("abc");
    expect(sanitizeVagaRequiredText("a".repeat(200), 120)).toHaveLength(120);
    expect(sanitizeVagaRequiredText(undefined, 120)).toBe("");
    expect(sanitizeVagaOptionalText("  abc ", 10)).toBe("abc");
    expect(sanitizeVagaOptionalText("   ", 10)).toBeUndefined();
    expect(sanitizeVagaOptionalText(null, 10)).toBeUndefined();
    expect(sanitizeVagaOptionalText("a".repeat(50), 10)).toHaveLength(10);
  });
});

describe("vagaFreeTextCounters onda18 — escrita", () => {
  it("assert de obrigatorio aceita valido/ausente e recusa branco/nulo/tipo/gigante", () => {
    expect(() => assertValidVagaRequiredText(undefined, "O titulo da vaga", VAGA_TITULO_MAX_LENGTH)).not.toThrow();
    expect(() => assertValidVagaRequiredText("Ajudante", "O titulo da vaga", VAGA_TITULO_MAX_LENGTH)).not.toThrow();
    expect(() => assertValidVagaRequiredText("   ", "O titulo da vaga", VAGA_TITULO_MAX_LENGTH)).toThrow(/titulo da vaga/);
    expect(() => assertValidVagaRequiredText(null, "O titulo da vaga", VAGA_TITULO_MAX_LENGTH)).toThrow(/titulo da vaga/);
    expect(() => assertValidVagaRequiredText(42, "O titulo da vaga", VAGA_TITULO_MAX_LENGTH)).toThrow(/titulo da vaga/);
    expect(
      () => assertValidVagaRequiredText("x".repeat(121), "O titulo da vaga", VAGA_TITULO_MAX_LENGTH),
    ).toThrow(/limite de 120 caracteres/);
    expect(
      () => assertValidVagaRequiredText("y".repeat(3001), "A descricao da vaga", VAGA_DESCRICAO_MAX_LENGTH),
    ).toThrow(/limite de 3000 caracteres/);
  });

  it("assert de opcional aceita ausente/vazio/valido e recusa tipo/gigante", () => {
    expect(() => assertValidVagaOptionalText(undefined, "O resumo da vaga", VAGA_RESUMO_MAX_LENGTH)).not.toThrow();
    expect(() => assertValidVagaOptionalText(null, "O resumo da vaga", VAGA_RESUMO_MAX_LENGTH)).not.toThrow();
    expect(() => assertValidVagaOptionalText("", "O resumo da vaga", VAGA_RESUMO_MAX_LENGTH)).not.toThrow();
    expect(() => assertValidVagaOptionalText("Resumo", "O resumo da vaga", VAGA_RESUMO_MAX_LENGTH)).not.toThrow();
    expect(() => assertValidVagaOptionalText(42, "O resumo da vaga", VAGA_RESUMO_MAX_LENGTH)).toThrow(/formato invalido/);
    expect(
      () => assertValidVagaOptionalText("r".repeat(201), "O resumo da vaga", VAGA_RESUMO_MAX_LENGTH),
    ).toThrow(/limite de 200 caracteres/);
    expect(
      () => assertValidVagaOptionalText("m".repeat(1001), "A mensagem da candidatura", VAGA_MENSAGEM_MAX_LENGTH),
    ).toThrow(/limite de 1000 caracteres/);
  });

  it("assertValidVagaWrite julga os textos da vaga no create e no update", () => {
    expect(() => assertValidVagaWrite({ titulo: "Ajudante", descricao: "Descricao" })).not.toThrow();
    expect(() => assertValidVagaWrite({ titulo: " " })).toThrow(/titulo da vaga/);
    expect(() => assertValidVagaWrite({ titulo: "x".repeat(121) })).toThrow(/titulo da vaga/);
    expect(() => assertValidVagaWrite({ descricao: "" })).toThrow(/descricao da vaga/);
    expect(() => assertValidVagaWrite({ resumo: "r".repeat(201) })).toThrow(/resumo da vaga/);
    expect(() => assertValidVagaWrite({ jornadaDescricao: "j".repeat(1001) })).toThrow(/jornada da vaga/);
    expect(() => assertValidVagaWrite({ applicationInstructions: "i".repeat(1001) })).toThrow(/instrucoes de candidatura/);
    expect(() => assertValidVagaWrite({ resumo: null, jornadaDescricao: undefined })).not.toThrow();
  });
});

describe("vagaFreeTextCounters onda18 — fiacao no servico e no admin", () => {
  it("create/update gravam os textos saneados", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain("titulo: sanitizeVagaRequiredText(vagaData.titulo, VAGA_TITULO_MAX_LENGTH)");
    expect(service).toContain("descricao: sanitizeVagaRequiredText(vagaData.descricao, VAGA_DESCRICAO_MAX_LENGTH)");
    expect(service).toContain("resumo: sanitizeVagaOptionalText(vagaData.resumo, VAGA_RESUMO_MAX_LENGTH) ?? null");
    expect(service).toContain("jornada_descricao: sanitizeVagaOptionalText(vagaData.jornadaDescricao, VAGA_JORNADA_MAX_LENGTH) ?? null");
    expect(service).toContain("application_instructions: sanitizeVagaOptionalText(vagaData.applicationInstructions, VAGA_INSTRUCOES_MAX_LENGTH) ?? null");
    expect(service).toContain("dbRow.titulo = sanitizeVagaRequiredText(updates.titulo, VAGA_TITULO_MAX_LENGTH)");
    expect(service).toContain("dbRow.descricao = sanitizeVagaRequiredText(updates.descricao, VAGA_DESCRICAO_MAX_LENGTH)");
    expect(service).toContain("dbRow.resumo = sanitizeVagaOptionalText(updates.resumo, VAGA_RESUMO_MAX_LENGTH) ?? null");
    expect(service).toContain("dbRow.jornada_descricao = sanitizeVagaOptionalText(updates.jornadaDescricao, VAGA_JORNADA_MAX_LENGTH) ?? null");
    expect(service).toContain("dbRow.application_instructions = sanitizeVagaOptionalText(updates.applicationInstructions, VAGA_INSTRUCOES_MAX_LENGTH) ?? null");
    expect(service).not.toContain("titulo: vagaData.titulo,");
    expect(service).not.toContain("dbRow.titulo = updates.titulo;");
  });

  it("applyToVaga julga e grava a mensagem saneada", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain('assertValidVagaOptionalText(input.mensagem, "A mensagem da candidatura", VAGA_MENSAGEM_MAX_LENGTH)');
    expect(service).toContain("mensagem: sanitizeVagaOptionalText(input.mensagem, VAGA_MENSAGEM_MAX_LENGTH) ?? null");
    expect(service).not.toContain("mensagem: input.mensagem?.trim() || null");
  });

  it("mapper do admin saneia titulo/descricao com os mesmos tetos", () => {
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(admin).toContain("titulo: sanitizeVagaRequiredText(row.titulo, VAGA_TITULO_MAX_LENGTH)");
    expect(admin).toContain("descricao: sanitizeVagaRequiredText(row.descricao, VAGA_DESCRICAO_MAX_LENGTH)");
    expect(admin).not.toContain("titulo: row.titulo,");
  });
});

describe("vagaFreeTextCounters onda18 — ciclo de CHECK no banco", () => {
  const CONSTRAINTS = [
    "vagas_titulo_length",
    "vagas_descricao_length",
    "vagas_resumo_length",
    "vagas_jornada_descricao_length",
    "vagas_application_instructions_length",
    "vagas_view_count_nonnegative",
    "vagas_application_count_nonnegative",
    "vagas_share_count_nonnegative",
    "vaga_applications_mensagem_length",
    "vaga_applications_resposta_empresa_length",
  ];

  it("migration NOT VALID cobre textos e contadores com o contrato do app", () => {
    const migration = readFileSync(
      "supabase/migrations/20261212621000_vagas_text_counter_checks.sql",
      "utf8",
    );
    for (const c of CONSTRAINTS) {
      expect(migration).toContain(c);
    }
    expect(migration).toContain("ALTER TABLE public.vagas");
    expect(migration).toContain("ALTER TABLE public.vaga_applications");
    expect(migration).toContain("NOT VALID");
    expect(migration).toContain("char_length(titulo) <= 120");
    expect(migration).toContain("char_length(descricao) <= 3000");
    expect(migration).toContain("char_length(resumo) <= 200");
    expect(migration).toContain("view_count >= 0");
    expect(migration).toContain("application_count >= 0");
    expect(migration).toContain("share_count >= 0");
  });

  it("auditoria somente-leitura usa a negacao exata das CHECKs", () => {
    const audit = readFileSync(
      "tools/supabase/audit-vagas-text-counter-constraints.sql",
      "utf8",
    );
    for (const c of CONSTRAINTS) {
      expect(audit).toContain(c);
    }
    expect(audit).toContain("char_length(titulo) > 120");
    expect(audit).toContain("char_length(descricao) > 3000");
    expect(audit).toContain("view_count IS NOT NULL AND NOT (view_count >= 0)");
    expect(audit).toContain("application_count IS NOT NULL AND NOT (application_count >= 0)");
    expect(audit).toContain("share_count IS NOT NULL AND NOT (share_count >= 0)");
    expect(audit).toContain("mensagem IS NOT NULL AND char_length(mensagem) > 1000");
    expect(audit).not.toMatch(/insert into|update public|delete from/i);
  });

  it("VALIDATE fail-closed cobre exatamente as CHECKs da onda 18", () => {
    const validate = readFileSync(
      "supabase/migrations/20261212622000_vagas_text_counter_validate_constraints.sql",
      "utf8",
    );
    for (const c of CONSTRAINTS) {
      expect(validate).toContain(c);
    }
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("VAGA_TEXT_COUNTER_VALIDATE_BLOCKED: constraint ausente");
    expect(validate).toContain("VAGA_TEXT_COUNTER_VALIDATE_BLOCKED: historico viola a constraint");
    expect(validate).toContain("convalidated");
    expect(validate).toContain("20261212360000");
  });
});
