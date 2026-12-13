import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assertValidVagaWrite, mapRowToVaga } from "../vagas.mapper";
import {
  assertValidVagaContactEmail,
  assertValidVagaContactPhone,
  sanitizeVagaContactEmail,
  sanitizeVagaContactPhone,
} from "../vagaQuantityExpiry";

/**
 * Onda 17 — canais de contato da vaga (application_whatsapp,
 * application_phone, application_email).
 * Os tres passavam crus nos dois mappers (typeof string bastava) e o
 * servico gravava cru no create/update: WhatsApp/telefone sem digito
 * suficiente pra discar, letra misturada e e-mail sem @ nem dominio
 * persistiam e eram exibidos como contato da vaga. O clique tinha
 * guarda parcial (buildMailtoUrl e o >= 10 digitos do WhatsApp), mas
 * o dado sujo seguia no dominio e no banco, sem nenhuma CHECK.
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

describe("vagaContactChannels onda17 — leitura (mapper unico)", () => {
  it("telefone brasileiro valido sobrevive, com trim e formatacao preservada", () => {
    const vaga = mapRowToVaga({
      ...base,
      application_whatsapp: "  +55 (71) 99999-0000  ",
      application_phone: "(71) 3333-4444",
    });
    expect(vaga.applicationWhatsapp).toBe("+55 (71) 99999-0000");
    expect(vaga.applicationPhone).toBe("(71) 3333-4444");
  });

  it("telefone curto, sem digito, com letra ou DDI errado vira ausencia", () => {
    for (const sujo of [
      "99999",
      "71 9999",
      "abcdefghij",
      "71 99999-000a",
      "+54 11 99999-0000",
      "123456789012",
      "",
      "   ",
    ]) {
      expect(mapRowToVaga({ ...base, application_whatsapp: sujo }).applicationWhatsapp).toBeUndefined();
      expect(mapRowToVaga({ ...base, application_phone: sujo }).applicationPhone).toBeUndefined();
    }
    expect(mapRowToVaga({ ...base, application_whatsapp: 71999990000 }).applicationWhatsapp).toBeUndefined();
    expect(mapRowToVaga({ ...base, application_phone: null }).applicationPhone).toBeUndefined();
  });

  it("e-mail valido sobrevive; sem @, sem dominio, com espaco ou gigante vira ausencia", () => {
    expect(
      mapRowToVaga({ ...base, application_email: "  vagas@empresa.com.br " }).applicationEmail,
    ).toBe("vagas@empresa.com.br");
    for (const sujo of [
      "vagasempresa.com",
      "vagas@empresa",
      "vagas @empresa.com",
      "vagas@empresa .com",
      "@empresa.com",
      "vagas@",
      `${"a".repeat(250)}@e.co`,
      "",
    ]) {
      expect(mapRowToVaga({ ...base, application_email: sujo }).applicationEmail).toBeUndefined();
    }
    expect(mapRowToVaga({ ...base, application_email: 42 }).applicationEmail).toBeUndefined();
  });

  it("puros: sanitize devolve undefined pro sujo e o texto limpo pro valido", () => {
    expect(sanitizeVagaContactPhone("5571999990000")).toBe("5571999990000");
    expect(sanitizeVagaContactPhone("71999990000")).toBe("71999990000");
    expect(sanitizeVagaContactPhone("123")).toBeUndefined();
    expect(sanitizeVagaContactEmail("a@b.co")).toBe("a@b.co");
    expect(sanitizeVagaContactEmail("a@b")).toBeUndefined();
  });
});

describe("vagaContactChannels onda17 — escrita", () => {
  it("asserts aceitam ausente/vazio/valido e recusam sujo nomeando o campo", () => {
    expect(() => assertValidVagaContactPhone(undefined, "WhatsApp de candidatura")).not.toThrow();
    expect(() => assertValidVagaContactPhone(null, "Telefone de candidatura")).not.toThrow();
    expect(() => assertValidVagaContactPhone("", "WhatsApp de candidatura")).not.toThrow();
    expect(() => assertValidVagaContactPhone("(71) 99999-0000", "WhatsApp de candidatura")).not.toThrow();
    expect(() => assertValidVagaContactPhone("999", "WhatsApp de candidatura")).toThrow(/WhatsApp de candidatura/);
    expect(() => assertValidVagaContactPhone("999", "Telefone de candidatura")).toThrow(/Telefone de candidatura/);
    expect(() => assertValidVagaContactEmail(undefined)).not.toThrow();
    expect(() => assertValidVagaContactEmail("vagas@empresa.com")).not.toThrow();
    expect(() => assertValidVagaContactEmail("vagas-empresa.com")).toThrow(/E-mail de candidatura/);
  });

  it("assertValidVagaWrite julga os tres canais no create e no update", () => {
    expect(() => assertValidVagaWrite({ applicationWhatsapp: "71999990000" })).not.toThrow();
    expect(() => assertValidVagaWrite({ applicationWhatsapp: "123" })).toThrow(/WhatsApp de candidatura/);
    expect(() => assertValidVagaWrite({ applicationPhone: "abc" })).toThrow(/Telefone de candidatura/);
    expect(() => assertValidVagaWrite({ applicationEmail: "sem-arroba" })).toThrow(/E-mail de candidatura/);
    expect(() => assertValidVagaWrite({ applicationEmail: null })).not.toThrow();
  });
});

describe("vagaContactChannels onda17 — fiacao no servico e no admin", () => {
  it("create/update gravam os canais saneados", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain("application_whatsapp: sanitizeVagaContactPhone(vagaData.applicationWhatsapp) ?? null");
    expect(service).toContain("application_email: sanitizeVagaContactEmail(vagaData.applicationEmail) ?? null");
    expect(service).toContain("application_phone: sanitizeVagaContactPhone(vagaData.applicationPhone) ?? null");
    expect(service).toContain("dbRow.application_whatsapp = sanitizeVagaContactPhone(updates.applicationWhatsapp) ?? null");
    expect(service).toContain("dbRow.application_email = sanitizeVagaContactEmail(updates.applicationEmail) ?? null");
    expect(service).toContain("dbRow.application_phone = sanitizeVagaContactPhone(updates.applicationPhone) ?? null");
    expect(service).not.toContain("application_whatsapp: vagaData.applicationWhatsapp,");
  });

  it("mapper do admin saneia e-mail e WhatsApp com fallback pro legado", () => {
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(admin).toContain("sanitizeVagaContactEmail(row.application_email) ?? sanitizeVagaContactEmail(row.contato_email)");
    expect(admin).toContain("sanitizeVagaContactPhone(row.application_whatsapp) ?? sanitizeVagaContactPhone(row.contato_whatsapp)");
    expect(admin).not.toContain("contatoWhatsapp: row.application_whatsapp ?? row.contato_whatsapp ?? undefined");
  });
});

describe("vagaContactChannels onda17 — ciclo de CHECK no banco", () => {
  const CONSTRAINTS = [
    "vagas_application_whatsapp_phone",
    "vagas_application_phone_phone",
    "vagas_application_email_format",
  ];

  it("migration NOT VALID cobre os tres canais com o contrato do app", () => {
    const migration = readFileSync(
      "supabase/migrations/20261212619000_vagas_contact_channels_checks.sql",
      "utf8",
    );
    for (const c of CONSTRAINTS) {
      expect(migration).toContain(c);
    }
    expect(migration).toContain("ALTER TABLE public.vagas");
    expect(migration).toContain("NOT VALID");
    expect(migration).toContain("regexp_replace(application_whatsapp, '[^0-9]', '', 'g')");
    expect(migration).toContain("^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$");
  });

  it("auditoria somente-leitura usa a negacao exata das CHECKs", () => {
    const audit = readFileSync(
      "tools/supabase/audit-vagas-contact-constraints.sql",
      "utf8",
    );
    for (const c of CONSTRAINTS) {
      expect(audit).toContain(c);
    }
    expect(audit).toContain("application_whatsapp IS NOT NULL AND NOT (");
    expect(audit).toContain("application_phone IS NOT NULL AND NOT (");
    expect(audit).toContain("application_email IS NOT NULL AND NOT (");
    expect(audit).not.toMatch(/insert into|update public|delete from/i);
  });

  it("VALIDATE fail-closed cobre exatamente as CHECKs da onda 17", () => {
    const validate = readFileSync(
      "supabase/migrations/20261212620000_vagas_contact_channels_validate_constraints.sql",
      "utf8",
    );
    for (const c of CONSTRAINTS) {
      expect(validate).toContain(c);
    }
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("VAGA_CONTACT_VALIDATE_BLOCKED: constraint ausente");
    expect(validate).toContain("VAGA_CONTACT_VALIDATE_BLOCKED: historico viola a constraint");
    expect(validate).toContain("convalidated");
    expect(validate).toContain("20261212340000");
  });
});
