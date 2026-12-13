import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assertValidVagaWrite, mapRowToVaga } from "../vagas.mapper";
import {
  assertValidVagaApplicationUrl,
  sanitizeVagaHttpUrl,
} from "../vagaQuantityExpiry";

/**
 * Onda 14 — URLs de candidatura/contato (application_url/contato_url).
 * Os dois mappers copiavam a string crua e a escrita gravava qualquer
 * texto: esquema nao-http ("javascript:", "data:"), URL com credencial
 * embutida, texto sem esquema e lixo com espaco/controle persistiam e
 * eram exibidos como link. O clique publico ja era protegido por
 * openSafeExternalUrl — o defeito era o dado sujo persistido/exibido.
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

describe("vagaApplicationUrl onda14 — sanitizeVagaHttpUrl (leitura)", () => {
  it("URL http/https valida sobrevive, com trim e sem reescrever", () => {
    expect(sanitizeVagaHttpUrl("https://empresa.com/vagas/123?origem=site#topo"))
      .toBe("https://empresa.com/vagas/123?origem=site#topo");
    expect(sanitizeVagaHttpUrl("  http://empresa.com.br/apply  "))
      .toBe("http://empresa.com.br/apply");
    expect(sanitizeVagaHttpUrl("https://empresa.com:8443/apply"))
      .toBe("https://empresa.com:8443/apply");
  });

  it("esquema nao-http vira ausencia", () => {
    expect(sanitizeVagaHttpUrl("javascript:alert(1)")).toBeUndefined();
    expect(sanitizeVagaHttpUrl("data:text/html;base64,PHNjcmlwdD4=")).toBeUndefined();
    expect(sanitizeVagaHttpUrl("mailto:rh@empresa.com")).toBeUndefined();
    expect(sanitizeVagaHttpUrl("tel:+5571999999999")).toBeUndefined();
    expect(sanitizeVagaHttpUrl("ftp://empresa.com/apply")).toBeUndefined();
  });

  it("sem esquema, relativo e protocol-relative viram ausencia (nada e inventado)", () => {
    expect(sanitizeVagaHttpUrl("empresa.com/vagas")).toBeUndefined();
    expect(sanitizeVagaHttpUrl("/vagas/123")).toBeUndefined();
    expect(sanitizeVagaHttpUrl("//empresa.com/vagas")).toBeUndefined();
  });

  it("credencial embutida, espaco, controle, vazio e nao-string viram ausencia", () => {
    expect(sanitizeVagaHttpUrl("https://user:pass@empresa.com/apply")).toBeUndefined();
    expect(sanitizeVagaHttpUrl("https://user@empresa.com/apply")).toBeUndefined();
    expect(sanitizeVagaHttpUrl("https://empresa.com/minha vaga")).toBeUndefined();
    expect(sanitizeVagaHttpUrl("https://empresa.com/\tapply")).toBeUndefined();
    expect(sanitizeVagaHttpUrl("")).toBeUndefined();
    expect(sanitizeVagaHttpUrl("   ")).toBeUndefined();
    expect(sanitizeVagaHttpUrl(null)).toBeUndefined();
    expect(sanitizeVagaHttpUrl(undefined)).toBeUndefined();
    expect(sanitizeVagaHttpUrl(42)).toBeUndefined();
    expect(sanitizeVagaHttpUrl("https://")).toBeUndefined();
  });

  it("URL acima de 2048 caracteres vira ausencia", () => {
    const longa = `https://empresa.com/${"a".repeat(2048)}`;
    expect(sanitizeVagaHttpUrl(longa)).toBeUndefined();
  });
});

describe("vagaApplicationUrl onda14 — escrita", () => {
  it("assertValidVagaApplicationUrl aceita ausente/vazia/valida e recusa suja", () => {
    expect(() => assertValidVagaApplicationUrl(undefined)).not.toThrow();
    expect(() => assertValidVagaApplicationUrl(null)).not.toThrow();
    expect(() => assertValidVagaApplicationUrl("")).not.toThrow();
    expect(() => assertValidVagaApplicationUrl("https://empresa.com/apply")).not.toThrow();
    expect(() => assertValidVagaApplicationUrl("javascript:alert(1)")).toThrow(/Link de candidatura/);
    expect(() => assertValidVagaApplicationUrl("empresa.com/apply")).toThrow(/Link de candidatura/);
    expect(() => assertValidVagaApplicationUrl("https://user@empresa.com/")).toThrow(/Link de candidatura/);
  });

  it("assertValidVagaWrite julga o applicationUrl no create e no update parcial", () => {
    expect(() => assertValidVagaWrite({ salaryMode: "a_combinar", applicationUrl: "https://empresa.com/apply" }, { completeSalary: true })).not.toThrow();
    expect(() => assertValidVagaWrite({ applicationUrl: "data:text/html,x" })).toThrow(/Link de candidatura/);
    expect(() => assertValidVagaWrite({ applicationUrl: null })).not.toThrow();
  });
});

describe("vagaApplicationUrl onda14 — fiacao nos mappers e no servico", () => {
  it("mapper unico descarta application_url sujo e preserva o valido", () => {
    expect(mapRowToVaga({ ...base, application_url: "javascript:alert(1)" }).applicationUrl).toBeUndefined();
    expect(mapRowToVaga({ ...base, application_url: "empresa.com/apply" }).applicationUrl).toBeUndefined();
    expect(mapRowToVaga({ ...base, application_url: " https://empresa.com/apply " }).applicationUrl).toBe("https://empresa.com/apply");
    expect(mapRowToVaga({ ...base }).applicationUrl).toBeUndefined();
  });

  it("mapper do admin saneia application_url e cai pro contato_url valido", () => {
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(admin).toContain(
      "contatoUrl: sanitizeVagaHttpUrl(row.application_url) ?? sanitizeVagaHttpUrl(row.contato_url)",
    );
    expect(admin).not.toContain("contatoUrl: row.application_url ?? row.contato_url");
  });

  it("VagasService grava a URL saneada no create e no update", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain("application_url: sanitizeVagaHttpUrl(vagaData.applicationUrl) ?? null");
    expect(service).toContain("dbRow.application_url = sanitizeVagaHttpUrl(updates.applicationUrl) ?? null");
    expect(service).not.toContain("application_url: vagaData.applicationUrl,");
  });
});

describe("vagaApplicationUrl onda14 — ciclo de CHECKs no banco", () => {
  const URL_CONSTRAINTS = ["vagas_application_url_http", "vagas_contato_url_http"] as const;

  it("migration NOT VALID cobre as duas colunas com o contrato http/https", () => {
    const migration = readFileSync(
      "supabase/migrations/20261212280000_vagas_application_url_protocol_checks.sql",
      "utf8",
    );
    for (const name of URL_CONSTRAINTS) {
      expect(migration).toContain(name);
    }
    expect(migration).toContain("NOT VALID");
    expect(migration).toContain("^https?://");
    expect(migration).toContain("char_length(application_url) <= 2048");
    expect(migration).toContain("char_length(contato_url) <= 2048");
  });

  it("auditoria somente-leitura usa a negacao exata das CHECKs", () => {
    const audit = readFileSync(
      "tools/supabase/audit-vagas-application-url-constraints.sql",
      "utf8",
    );
    for (const name of URL_CONSTRAINTS) {
      expect(audit).toContain(name);
    }
    expect(audit).toContain("application_url IS NOT NULL AND NOT (");
    expect(audit).toContain("contato_url IS NOT NULL AND NOT (");
    expect(audit).not.toMatch(/insert into|update public|delete from/i);
  });

  it("VALIDATE fail-closed cobre exatamente as 2 CHECKs da onda 14", () => {
    const validate = readFileSync(
      "supabase/migrations/20261212290000_vagas_application_url_validate_constraints.sql",
      "utf8",
    );
    for (const name of URL_CONSTRAINTS) {
      expect(validate).toContain(name);
    }
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("VAGAS_APPLICATION_URL_VALIDATE_BLOCKED: constraint ausente");
    expect(validate).toContain("VAGAS_APPLICATION_URL_VALIDATE_BLOCKED: historico viola a constraint");
    expect(validate).toContain("convalidated");
    expect(validate).toContain("20261212280000");
  });
});
