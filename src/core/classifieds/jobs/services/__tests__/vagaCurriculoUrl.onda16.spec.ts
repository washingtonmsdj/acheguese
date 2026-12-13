import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapRowToCandidatura } from "../vagas.mapper";
import { assertValidVagaCurriculoUrl } from "../vagaQuantityExpiry";

/**
 * Onda 16 — URL do curriculo da candidatura (curriculo_url).
 * Mesma classe das ondas 14/15: mapRowToCandidatura copiava a string
 * crua (typeof string bastava) e applyToVaga gravava cru (so trim).
 * O link e entregue a empresa dona da vaga como link clicavel da
 * candidatura — esquema nao-http, credencial embutida, texto sem
 * esquema e lixo persistiam e eram servidos como curriculo. O contrato
 * e o mesmo puro das ondas 14/15 (sanitizeVagaHttpUrl), sem regra
 * duplicada.
 */

const base = {
  id: "c1",
  vaga_id: "v1",
  candidato_profile_id: "p1",
  status: "pending",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

describe("vagaCurriculoUrl onda16 — leitura (mapper unico)", () => {
  it("URL http/https valida sobrevive, com trim e sem reescrever", () => {
    const candidatura = mapRowToCandidatura({
      ...base,
      curriculo_url: "  https://arquivos.candidato.com/curriculo.pdf  ",
    });
    expect(candidatura.curriculoUrl).toBe("https://arquivos.candidato.com/curriculo.pdf");
  });

  it("esquema nao-http vira ausencia", () => {
    for (const suja of [
      "javascript:alert(1)",
      "data:application/pdf;base64,JVBERi0=",
      "blob:https://candidato.com/123",
      "ftp://candidato.com/curriculo.pdf",
    ]) {
      expect(mapRowToCandidatura({ ...base, curriculo_url: suja }).curriculoUrl).toBeUndefined();
    }
  });

  it("sem esquema, credencial, espaco, vazio e nao-string viram ausencia", () => {
    for (const suja of [
      "candidato.com/curriculo.pdf",
      "//candidato.com/curriculo.pdf",
      "https://user:pass@candidato.com/curriculo.pdf",
      "https://candidato.com/meu curriculo.pdf",
      "",
      "   ",
    ]) {
      expect(mapRowToCandidatura({ ...base, curriculo_url: suja }).curriculoUrl).toBeUndefined();
    }
    expect(mapRowToCandidatura({ ...base, curriculo_url: 42 }).curriculoUrl).toBeUndefined();
    expect(mapRowToCandidatura({ ...base, curriculo_url: null }).curriculoUrl).toBeUndefined();
    expect(mapRowToCandidatura({ ...base }).curriculoUrl).toBeUndefined();
  });
});

describe("vagaCurriculoUrl onda16 — escrita", () => {
  it("assertValidVagaCurriculoUrl aceita ausente/vazia/valida e recusa suja", () => {
    expect(() => assertValidVagaCurriculoUrl(undefined)).not.toThrow();
    expect(() => assertValidVagaCurriculoUrl(null)).not.toThrow();
    expect(() => assertValidVagaCurriculoUrl("")).not.toThrow();
    expect(() => assertValidVagaCurriculoUrl("https://candidato.com/cv.pdf")).not.toThrow();
    expect(() => assertValidVagaCurriculoUrl("data:application/pdf;base64,x")).toThrow(/curriculo da candidatura/);
    expect(() => assertValidVagaCurriculoUrl("candidato.com/cv.pdf")).toThrow(/curriculo da candidatura/);
    expect(() => assertValidVagaCurriculoUrl("https://user@candidato.com/cv.pdf")).toThrow(/curriculo da candidatura/);
  });
});

describe("vagaCurriculoUrl onda16 — fiacao no servico", () => {
  it("applyToVaga valida antes de gravar e grava a URL saneada", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain("assertValidVagaCurriculoUrl(input.curriculoUrl)");
    expect(service).toContain("curriculo_url: sanitizeVagaHttpUrl(input.curriculoUrl) ?? null");
    expect(service).not.toContain("curriculo_url: input.curriculoUrl?.trim() || null");
  });

  it("mapper do admin nao expoe curriculo (declarado: AdminVagasService nao le candidaturas)", () => {
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(admin).not.toContain("curriculo_url");
    expect(admin).not.toContain("vaga_applications");
  });
});

describe("vagaCurriculoUrl onda16 — ciclo de CHECK no banco", () => {
  const CONSTRAINT = "vaga_applications_curriculo_url_http";

  it("migration NOT VALID cobre curriculo_url com o contrato http/https", () => {
    const migration = readFileSync(
      "supabase/migrations/20261212618000_vaga_applications_curriculo_url_protocol_check.sql",
      "utf8",
    );
    expect(migration).toContain(CONSTRAINT);
    expect(migration).toContain("ALTER TABLE public.vaga_applications");
    expect(migration).toContain("NOT VALID");
    expect(migration).toContain("^https?://");
    expect(migration).toContain("char_length(curriculo_url) <= 2048");
  });

  it("auditoria somente-leitura usa a negacao exata da CHECK", () => {
    const audit = readFileSync(
      "tools/supabase/audit-vaga-applications-curriculo-url-constraints.sql",
      "utf8",
    );
    expect(audit).toContain(CONSTRAINT);
    expect(audit).toContain("curriculo_url IS NOT NULL AND NOT (");
    expect(audit).not.toMatch(/insert into|update public|delete from/i);
  });

  it("VALIDATE fail-closed cobre exatamente a CHECK da onda 16", () => {
    const validate = readFileSync(
      "supabase/migrations/20261212618500_vaga_applications_curriculo_url_validate_constraint.sql",
      "utf8",
    );
    expect(validate).toContain(CONSTRAINT);
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("VAGA_CURRICULO_URL_VALIDATE_BLOCKED: constraint ausente");
    expect(validate).toContain("VAGA_CURRICULO_URL_VALIDATE_BLOCKED: historico viola a constraint");
    expect(validate).toContain("convalidated");
    expect(validate).toContain("20261212320000");
  });
});
