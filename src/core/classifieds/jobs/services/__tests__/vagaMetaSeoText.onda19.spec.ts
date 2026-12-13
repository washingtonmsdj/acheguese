import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidVagaWrite,
  mapRowToVaga,
} from "../vagas.mapper";
import {
  sanitizeVagaOptionalText,
  VAGA_META_DESCRIPTION_MAX_LENGTH,
  VAGA_META_TITLE_MAX_LENGTH,
} from "../vagaQuantityExpiry";

/**
 * Onda 19 — textos de SEO da vaga (meta_title/meta_description) com
 * trim e teto nas 3 camadas.
 * O mapper unico copiava a string crua (so typeof string): sem trim
 * (branco virava titulo de compartilhamento) e sem teto (string
 * gigante persistia por escrita direta e era servida como
 * titulo/descricao de compartilhamento da vaga). Create/update
 * gravavam crus e o banco nao tinha CHECK nenhuma — as colunas
 * nasceram TEXT sem limite (meta_title em 20260920004231).
 * Tetos do proprio sistema, nenhum numero novo: a tela de SEO do
 * app exibe "60 caracteres" pro meta titulo e "160 caracteres" pra
 * meta descricao (EventsOrganizerStepSeoExtras) e o workflow de
 * publicacao da vaga gera a meta_description com slice(0, 160).
 * Reuso dos puros da onda 18 (sanitize/assert OptionalText) — sem
 * regra duplicada. Admin declarado fora com trava: AdminVaga nao
 * expoe meta_title/meta_description.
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

describe("vagaMetaSeoText onda19 — tetos sao os do proprio sistema", () => {
  it("60/160 batem com a tela de SEO e com o workflow de publicacao", () => {
    expect(VAGA_META_TITLE_MAX_LENGTH).toBe(60);
    expect(VAGA_META_DESCRIPTION_MAX_LENGTH).toBe(160);
    const seoStep = readFileSync(
      "src/modules/community-events/pages/EventsOrganizerStepSeoExtras.tsx",
      "utf8",
    );
    expect(seoStep).toContain("/60 caracteres");
    expect(seoStep).toContain("/160 caracteres");
    const workflow = readFileSync(
      "src/modules/classifieds/jobs/services/VagasPublishWorkflowService.ts",
      "utf8",
    );
    expect(workflow).toContain("slice(0, 160)");
  });
});

describe("vagaMetaSeoText onda19 — leitura (mapper unico)", () => {
  it("meta titulo/descricao: trim, branco vira ausencia e teto corta", () => {
    const vaga = mapRowToVaga({
      ...base,
      meta_title: "  Ajudante | Oficina  ",
      meta_description: "  Vaga de ajudante na Oficina. ",
    });
    expect(vaga.metaTitle).toBe("Ajudante | Oficina");
    expect(vaga.metaDescription).toBe("Vaga de ajudante na Oficina.");
    expect(mapRowToVaga({ ...base, meta_title: "   " }).metaTitle).toBeUndefined();
    expect(mapRowToVaga({ ...base, meta_description: " " }).metaDescription).toBeUndefined();
    expect(
      mapRowToVaga({ ...base, meta_title: "t".repeat(200) }).metaTitle,
    ).toHaveLength(VAGA_META_TITLE_MAX_LENGTH);
    expect(
      mapRowToVaga({ ...base, meta_description: "d".repeat(500) }).metaDescription,
    ).toHaveLength(VAGA_META_DESCRIPTION_MAX_LENGTH);
  });

  it("tipo errado e ausencia viram ausencia (nunca texto inventado)", () => {
    expect(mapRowToVaga({ ...base, meta_title: 42 }).metaTitle).toBeUndefined();
    expect(mapRowToVaga({ ...base, meta_title: null }).metaTitle).toBeUndefined();
    expect(mapRowToVaga({ ...base, meta_description: { texto: "x" } }).metaDescription).toBeUndefined();
    expect(mapRowToVaga({ ...base }).metaTitle).toBeUndefined();
    expect(mapRowToVaga({ ...base }).metaDescription).toBeUndefined();
  });

  it("sanitizeVagaOptionalText com os tetos de SEO segue o contrato da onda 18", () => {
    expect(sanitizeVagaOptionalText("  Titulo SEO  ", VAGA_META_TITLE_MAX_LENGTH)).toBe("Titulo SEO");
    expect(sanitizeVagaOptionalText("   ", VAGA_META_DESCRIPTION_MAX_LENGTH)).toBeUndefined();
    expect(sanitizeVagaOptionalText(123, VAGA_META_TITLE_MAX_LENGTH)).toBeUndefined();
  });
});

describe("vagaMetaSeoText onda19 — escrita (assertValidVagaWrite + servico)", () => {
  it("assertValidVagaWrite julga os textos de SEO no create e no update", () => {
    expect(() =>
      assertValidVagaWrite({ metaTitle: "Titulo", metaDescription: "Descricao" }),
    ).not.toThrow();
    expect(() => assertValidVagaWrite({ metaTitle: null, metaDescription: undefined })).not.toThrow();
    expect(() => assertValidVagaWrite({ metaTitle: "t".repeat(61) })).toThrow(/meta titulo da vaga/);
    expect(() => assertValidVagaWrite({ metaDescription: "d".repeat(161) })).toThrow(/meta descricao da vaga/);
    expect(() => assertValidVagaWrite({ metaTitle: 42 as never })).toThrow(/formato invalido/);
  });

  it("create/update gravam os textos de SEO saneados", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain(
      "meta_title: sanitizeVagaOptionalText(vagaData.metaTitle, VAGA_META_TITLE_MAX_LENGTH) ?? null",
    );
    expect(service).toContain(
      "meta_description: sanitizeVagaOptionalText(vagaData.metaDescription, VAGA_META_DESCRIPTION_MAX_LENGTH) ?? null",
    );
    expect(service).toContain(
      "dbRow.meta_title = sanitizeVagaOptionalText(updates.metaTitle, VAGA_META_TITLE_MAX_LENGTH) ?? null",
    );
    expect(service).toContain(
      "dbRow.meta_description = sanitizeVagaOptionalText(updates.metaDescription, VAGA_META_DESCRIPTION_MAX_LENGTH) ?? null",
    );
    expect(service).not.toContain("meta_title: vagaData.metaTitle,");
    expect(service).not.toContain("dbRow.meta_title = updates.metaTitle;");
  });

  it("mapper do admin nao expoe meta de SEO (declarado fora, com trava)", () => {
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(admin).not.toContain("meta_title");
    expect(admin).not.toContain("metaTitle");
  });
});

describe("vagaMetaSeoText onda19 — ciclo de CHECK no banco", () => {
  const CONSTRAINTS = ["vagas_meta_title_length", "vagas_meta_description_length"];

  it("migration NOT VALID cobre os textos de SEO com o contrato do app", () => {
    const migration = readFileSync(
      "supabase/migrations/20261212380000_vagas_meta_seo_text_checks.sql",
      "utf8",
    );
    for (const c of CONSTRAINTS) {
      expect(migration).toContain(c);
    }
    expect(migration).toContain("ALTER TABLE public.vagas");
    expect(migration).toContain("NOT VALID");
    expect(migration).toContain("char_length(meta_title) <= 60");
    expect(migration).toContain("char_length(meta_description) <= 160");
  });

  it("auditoria somente-leitura usa a negacao exata das CHECKs", () => {
    const audit = readFileSync(
      "tools/supabase/audit-vagas-meta-seo-constraints.sql",
      "utf8",
    );
    for (const c of CONSTRAINTS) {
      expect(audit).toContain(c);
    }
    expect(audit).toContain("meta_title IS NOT NULL AND char_length(meta_title) > 60");
    expect(audit).toContain("meta_description IS NOT NULL AND char_length(meta_description) > 160");
    expect(audit).not.toMatch(/insert into|update public|delete from/i);
  });

  it("VALIDATE fail-closed cobre exatamente as CHECKs da onda 19", () => {
    const validate = readFileSync(
      "supabase/migrations/20261212390000_vagas_meta_seo_text_validate_constraints.sql",
      "utf8",
    );
    for (const c of CONSTRAINTS) {
      expect(validate).toContain(c);
    }
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("VAGA_META_SEO_VALIDATE_BLOCKED: constraint ausente");
    expect(validate).toContain("VAGA_META_SEO_VALIDATE_BLOCKED: historico viola a constraint");
    expect(validate).toContain("convalidated");
    expect(validate).toContain("20261212380000");
  });
});
