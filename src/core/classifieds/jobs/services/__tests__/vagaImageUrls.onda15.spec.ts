import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assertValidVagaWrite, mapRowToVaga } from "../vagas.mapper";
import { assertValidVagaImageUrl } from "../vagaQuantityExpiry";

/**
 * Onda 15 — URLs de imagem (empresa_logo_url/og_image_url).
 * Mesma classe da onda 14: o mapper unico copiava as duas strings cruas
 * (typeof string bastava) e o servico gravava cru no create/update.
 * A logo vira <img src> no card e no detalhe publico e a og_image_url
 * vira a imagem de compartilhamento — esquema nao-http, credencial
 * embutida, texto sem esquema e lixo persistiam e eram servidos como
 * imagem. O contrato e o mesmo puro da onda 14 (sanitizeVagaHttpUrl),
 * sem regra duplicada.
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

describe("vagaImageUrls onda15 — leitura (mapper unico)", () => {
  it("URL http/https valida sobrevive, com trim e sem reescrever", () => {
    const vaga = mapRowToVaga({
      ...base,
      empresa_logo_url: "  https://cdn.empresa.com/logo.png  ",
      og_image_url: "https://empresa.com/og/vaga-123.jpg?w=1200",
    });
    expect(vaga.empresaLogoUrl).toBe("https://cdn.empresa.com/logo.png");
    expect(vaga.ogImageUrl).toBe("https://empresa.com/og/vaga-123.jpg?w=1200");
  });

  it("esquema nao-http vira ausencia nos dois campos", () => {
    for (const suja of [
      "javascript:alert(1)",
      "data:image/png;base64,iVBORw0KGgo=",
      "blob:https://empresa.com/123",
      "ftp://empresa.com/logo.png",
    ]) {
      expect(mapRowToVaga({ ...base, empresa_logo_url: suja }).empresaLogoUrl).toBeUndefined();
      expect(mapRowToVaga({ ...base, og_image_url: suja }).ogImageUrl).toBeUndefined();
    }
  });

  it("sem esquema, credencial, espaco, vazio e nao-string viram ausencia", () => {
    for (const suja of [
      "empresa.com/logo.png",
      "//empresa.com/logo.png",
      "https://user:pass@empresa.com/logo.png",
      "https://empresa.com/minha logo.png",
      "",
      "   ",
    ]) {
      expect(mapRowToVaga({ ...base, empresa_logo_url: suja }).empresaLogoUrl).toBeUndefined();
      expect(mapRowToVaga({ ...base, og_image_url: suja }).ogImageUrl).toBeUndefined();
    }
    expect(mapRowToVaga({ ...base, empresa_logo_url: 42 }).empresaLogoUrl).toBeUndefined();
    expect(mapRowToVaga({ ...base, og_image_url: null }).ogImageUrl).toBeUndefined();
    expect(mapRowToVaga({ ...base }).empresaLogoUrl).toBeUndefined();
    expect(mapRowToVaga({ ...base }).ogImageUrl).toBeUndefined();
  });
});

describe("vagaImageUrls onda15 — escrita", () => {
  it("assertValidVagaImageUrl aceita ausente/vazia/valida e recusa suja nomeando o campo", () => {
    expect(() => assertValidVagaImageUrl(undefined, "Logo da empresa")).not.toThrow();
    expect(() => assertValidVagaImageUrl(null, "Logo da empresa")).not.toThrow();
    expect(() => assertValidVagaImageUrl("", "Imagem de compartilhamento")).not.toThrow();
    expect(() => assertValidVagaImageUrl("https://empresa.com/logo.png", "Logo da empresa")).not.toThrow();
    expect(() => assertValidVagaImageUrl("data:image/png;base64,x", "Logo da empresa")).toThrow(/Logo da empresa/);
    expect(() => assertValidVagaImageUrl("empresa.com/og.png", "Imagem de compartilhamento")).toThrow(/Imagem de compartilhamento/);
    expect(() => assertValidVagaImageUrl("https://user@empresa.com/og.png", "Imagem de compartilhamento")).toThrow(/Imagem de compartilhamento/);
  });

  it("assertValidVagaWrite julga logo e og no create e no update parcial", () => {
    expect(() => assertValidVagaWrite(
      { salaryMode: "a_combinar", empresaLogoUrl: "https://empresa.com/logo.png", ogImageUrl: "https://empresa.com/og.png" },
      { completeSalary: true },
    )).not.toThrow();
    expect(() => assertValidVagaWrite({ empresaLogoUrl: "javascript:alert(1)" })).toThrow(/Logo da empresa/);
    expect(() => assertValidVagaWrite({ ogImageUrl: "data:image/png;base64,x" })).toThrow(/Imagem de compartilhamento/);
    expect(() => assertValidVagaWrite({ empresaLogoUrl: null, ogImageUrl: null })).not.toThrow();
  });
});

describe("vagaImageUrls onda15 — fiacao no servico", () => {
  it("VagasService grava as URLs de imagem saneadas no create e no update", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain("empresa_logo_url: sanitizeVagaHttpUrl(vagaData.empresaLogoUrl) ?? null");
    expect(service).toContain("og_image_url: sanitizeVagaHttpUrl(vagaData.ogImageUrl) ?? null");
    expect(service).toContain("dbRow.empresa_logo_url = sanitizeVagaHttpUrl(updates.empresaLogoUrl) ?? null");
    expect(service).toContain("dbRow.og_image_url = sanitizeVagaHttpUrl(updates.ogImageUrl) ?? null");
    expect(service).not.toContain("empresa_logo_url: vagaData.empresaLogoUrl,");
    expect(service).not.toContain("og_image_url: vagaData.ogImageUrl,");
  });

  it("mapper do admin nao expoe logo/og (declarado: sem campo no AdminVaga)", () => {
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(admin).not.toContain("empresa_logo_url");
    expect(admin).not.toContain("og_image_url");
  });
});

describe("vagaImageUrls onda15 — ciclo de CHECKs no banco", () => {
  const IMAGE_URL_CONSTRAINTS = ["vagas_empresa_logo_url_http", "vagas_og_image_url_http"] as const;

  it("migration NOT VALID cobre as duas colunas com o contrato http/https", () => {
    const migration = readFileSync(
      "supabase/migrations/20261212616000_vagas_image_url_protocol_checks.sql",
      "utf8",
    );
    for (const name of IMAGE_URL_CONSTRAINTS) {
      expect(migration).toContain(name);
    }
    expect(migration).toContain("NOT VALID");
    expect(migration).toContain("^https?://");
    expect(migration).toContain("char_length(empresa_logo_url) <= 2048");
    expect(migration).toContain("char_length(og_image_url) <= 2048");
  });

  it("auditoria somente-leitura usa a negacao exata das CHECKs", () => {
    const audit = readFileSync(
      "tools/supabase/audit-vagas-image-url-constraints.sql",
      "utf8",
    );
    for (const name of IMAGE_URL_CONSTRAINTS) {
      expect(audit).toContain(name);
    }
    expect(audit).toContain("empresa_logo_url IS NOT NULL AND NOT (");
    expect(audit).toContain("og_image_url IS NOT NULL AND NOT (");
    expect(audit).not.toMatch(/insert into|update public|delete from/i);
  });

  it("VALIDATE fail-closed cobre exatamente as 2 CHECKs da onda 15", () => {
    const validate = readFileSync(
      "supabase/migrations/20261212617000_vagas_image_url_validate_constraints.sql",
      "utf8",
    );
    for (const name of IMAGE_URL_CONSTRAINTS) {
      expect(validate).toContain(name);
    }
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("VAGAS_IMAGE_URL_VALIDATE_BLOCKED: constraint ausente");
    expect(validate).toContain("VAGAS_IMAGE_URL_VALIDATE_BLOCKED: historico viola a constraint");
    expect(validate).toContain("convalidated");
    expect(validate).toContain("20261212300000");
  });
});
