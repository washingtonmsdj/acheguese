import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidVagaWrite,
  mapRowToVaga,
} from "../vagas.mapper";
import {
  assertValidVagaSlug,
  sanitizeVagaSlug,
  VAGA_EMPRESA_NOME_MAX_LENGTH,
  VAGA_SLUG_MAX_LENGTH,
  VAGA_SLUG_PATTERN,
  VAGA_TITULO_MAX_LENGTH,
} from "../vagaQuantityExpiry";

/**
 * Onda 21 — slug da vaga com formato e teto nas 3 camadas.
 * A coluna nasceu TEXT UNIQUE NOT NULL em 20260416180000 (legado
 * preenchido com gen_random_uuid()::text) sem CHECK nenhuma, e o
 * mapper unico era o ultimo campo copiado com String(...) cru:
 * numero virava "123", objeto "[object Object]", e maiuscula,
 * espaco, acento e string gigante viravam a URL canonica da vaga
 * (/vagas/:uf/:cidade/:slug). Create gravava o slug cru
 * (assertValidVagaWrite nem conhecia o campo); updateVaga nem
 * mapeia slug (imutavel pelo servico — travado aqui); o admin nao
 * expoe slug (declarado fora, travado aqui).
 * Contrato do proprio sistema, nenhum numero novo:
 * - formato: o alfabeto do gerador da vaga (generateSlug) — o
 *   mesmo do slug de profissional (professionalSchemas) — e dos
 *   legados UUID/mock-feed: [a-z0-9] minusculo separado por
 *   hifens simples, sem hifen nas pontas;
 * - teto 230: a maior saida legitima do gerador = titulo no teto
 *   do formulario (120) + "-" + empresa no teto (100) + "-" +
 *   timestamp base36 do Date.now() (8). O gerador passou a cortar
 *   a base preservando o sufixo de unicidade, e titulo/empresa so
 *   de simbolos geram o timestamp sozinho em vez de "-timestamp".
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

describe("vagaSlug onda21 — contrato e o do proprio sistema", () => {
  it("teto 230 = maior saida legitima do gerador (titulo + empresa + timestamp)", () => {
    expect(VAGA_SLUG_MAX_LENGTH).toBe(230);
    expect(VAGA_SLUG_MAX_LENGTH).toBe(
      VAGA_TITULO_MAX_LENGTH + 1 + VAGA_EMPRESA_NOME_MAX_LENGTH + 1 + 8,
    );
  });

  it("alfabeto bate com o slug de profissional do sistema", () => {
    const professional = readFileSync(
      "src/shared/schemas/professional/professionalSchemas.ts",
      "utf8",
    );
    expect(professional).toContain("/^[a-z0-9][a-z0-9-]*[a-z0-9]$/");
    // Tudo que o schema de profissional aceita, o da vaga aceita.
    for (const slug of ["ab", "ajudante-de-pedreiro", "loja-123"]) {
      expect(VAGA_SLUG_PATTERN.test(slug)).toBe(true);
    }
  });

  it("formatos legitimos do sistema passam: gerador, UUID legado e mock-feed", () => {
    expect(sanitizeVagaSlug("ajudante-de-pedreiro-oficina-do-ze-m3k9x2ab")).toBe(
      "ajudante-de-pedreiro-oficina-do-ze-m3k9x2ab",
    );
    expect(sanitizeVagaSlug("3f8a2c1e-1234-4a5b-8c7d-0123456789ab")).toBe(
      "3f8a2c1e-1234-4a5b-8c7d-0123456789ab",
    );
    expect(sanitizeVagaSlug("mock-feed-vaga-1")).toBe("mock-feed-vaga-1");
    expect(sanitizeVagaSlug("a".repeat(230))).toBe("a".repeat(230));
  });

  it("sujo vira ausencia: tipo errado, maiuscula, espaco, acento, hifen errado, gigante", () => {
    expect(sanitizeVagaSlug(123)).toBeUndefined();
    expect(sanitizeVagaSlug({ slug: "x" })).toBeUndefined();
    expect(sanitizeVagaSlug(null)).toBeUndefined();
    expect(sanitizeVagaSlug(undefined)).toBeUndefined();
    expect(sanitizeVagaSlug("")).toBeUndefined();
    expect(sanitizeVagaSlug("Ajudante")).toBeUndefined();
    expect(sanitizeVagaSlug("ajudante de pedreiro")).toBeUndefined();
    expect(sanitizeVagaSlug("açougueiro")).toBeUndefined();
    expect(sanitizeVagaSlug("-ajudante")).toBeUndefined();
    expect(sanitizeVagaSlug("ajudante-")).toBeUndefined();
    expect(sanitizeVagaSlug("ajudante--geral")).toBeUndefined();
    expect(sanitizeVagaSlug("ajudante_geral")).toBeUndefined();
    expect(sanitizeVagaSlug("a".repeat(231))).toBeUndefined();
  });
});

describe("vagaSlug onda21 — leitura (mapper unico)", () => {
  it("slug valido passa intacto; sujo vira \"\" (ausencia do mapper), nunca String(...) cru", () => {
    expect(mapRowToVaga(base).slug).toBe(base.slug);
    expect(mapRowToVaga({ ...base, slug: 123 }).slug).toBe("");
    expect(mapRowToVaga({ ...base, slug: { valor: "x" } }).slug).toBe("");
    expect(mapRowToVaga({ ...base, slug: null }).slug).toBe("");
    expect(mapRowToVaga({ ...base, slug: "Slug Com Espaco" }).slug).toBe("");
    expect(mapRowToVaga({ ...base, slug: "a".repeat(500) }).slug).toBe("");
    const mapper = readFileSync(
      "src/core/classifieds/jobs/services/vagas.mapper.ts",
      "utf8",
    );
    expect(mapper).toContain("slug: sanitizeVagaSlug(raw.slug) ?? ''");
    expect(mapper).not.toContain("slug: String(raw.slug");
  });
});

describe("vagaSlug onda21 — escrita (assert + servico + gerador)", () => {
  it("assertValidVagaWrite julga o slug presente; undefined nao julga", () => {
    expect(() => assertValidVagaWrite({ slug: "ajudante-geral-m3k9x2ab" })).not.toThrow();
    expect(() => assertValidVagaWrite({ slug: undefined })).not.toThrow();
    expect(() => assertValidVagaWrite({})).not.toThrow();
    expect(() => assertValidVagaWrite({ slug: null })).toThrow(/Slug da vaga/);
    expect(() => assertValidVagaWrite({ slug: "" })).toThrow(/Slug da vaga/);
    expect(() => assertValidVagaWrite({ slug: "Slug Maiusculo" })).toThrow(/Slug da vaga/);
    expect(() => assertValidVagaWrite({ slug: "-com-hifen-na-ponta" })).toThrow(/Slug da vaga/);
    expect(() => assertValidVagaWrite({ slug: "a".repeat(231) })).toThrow(/Slug da vaga/);
    expect(() => assertValidVagaSlug("ajudante")).not.toThrow();
    expect(() => assertValidVagaSlug(undefined)).not.toThrow();
    expect(() => assertValidVagaSlug(42)).toThrow(/Slug da vaga/);
  });

  it("create grava o slug saneado e recusa slug ausente/invalido antes do insert", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain("const slug = sanitizeVagaSlug(vagaData.slug);");
    expect(service).toContain("slug,");
    expect(service).not.toContain("slug: vagaData.slug,");
  });

  it("getVagaBySlug nem consulta com slug fora do contrato", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain("const normalizedSlug = sanitizeVagaSlug(slug);");
    expect(service).toContain("if (!normalizedSlug) return null;");
    expect(service).toContain(".eq('slug', normalizedSlug)");
  });

  it("updateVaga nao mapeia slug (imutavel pelo servico) e admin nao expoe slug", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).not.toContain("dbRow.slug");
    expect(service).not.toContain("updates.slug");
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(admin).not.toContain("slug");
  });

  it("gerador corta a base no teto preservando o sufixo e nunca gera hifen na ponta", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain("VAGA_SLUG_MAX_LENGTH - timestamp.length - 1");
    expect(service).toContain("base ? `${base}-${timestamp}` : timestamp");
  });
});

describe("vagaSlug onda21 — ciclo de CHECK no banco", () => {
  it("migration NOT VALID fecha formato e teto com o contrato do app", () => {
    const migration = readFileSync(
      "supabase/migrations/20261212625000_vagas_slug_format_check.sql",
      "utf8",
    );
    expect(migration).toContain("vagas_slug_format");
    expect(migration).toContain("ALTER TABLE public.vagas");
    expect(migration).toContain("NOT VALID");
    expect(migration).toContain("slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 230");
  });

  it("auditoria somente-leitura usa a negacao exata da CHECK", () => {
    const audit = readFileSync(
      "tools/supabase/audit-vagas-slug-constraints.sql",
      "utf8",
    );
    expect(audit).toContain("vagas_slug_format");
    expect(audit).toContain("slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR char_length(slug) > 230");
    expect(audit).not.toMatch(/insert into|update public|delete from/i);
  });

  it("VALIDATE fail-closed cobre exatamente a CHECK da onda 21", () => {
    const validate = readFileSync(
      "supabase/migrations/20261212625500_vagas_slug_format_validate_constraint.sql",
      "utf8",
    );
    expect(validate).toContain("vagas_slug_format");
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("VAGA_SLUG_VALIDATE_BLOCKED: constraint ausente");
    expect(validate).toContain("VAGA_SLUG_VALIDATE_BLOCKED: historico viola a constraint");
    expect(validate).toContain("convalidated");
    expect(validate).toContain("20261212460000");
  });
});
