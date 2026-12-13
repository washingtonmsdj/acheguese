import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidExpiresAt,
  assertValidVagasQuantidade,
  sanitizeExpiresAt,
  sanitizeVagasQuantidade,
} from "../vagaQuantityExpiry";

describe("vagaQuantityExpiry onda10 — quantidade fail-closed", () => {
  it("leitura: so inteiro >= 1 e quantidade; resto cai pro padrao 1", () => {
    expect(sanitizeVagasQuantidade(3)).toBe(3);
    expect(sanitizeVagasQuantidade(1)).toBe(1);
    expect(sanitizeVagasQuantidade(0)).toBe(1);
    expect(sanitizeVagasQuantidade(-2)).toBe(1);
    expect(sanitizeVagasQuantidade(2.5)).toBe(1);
    expect(sanitizeVagasQuantidade(Number.NaN)).toBe(1);
    expect(sanitizeVagasQuantidade("3")).toBe(1);
    expect(sanitizeVagasQuantidade(null)).toBe(1);
    expect(sanitizeVagasQuantidade(undefined)).toBe(1);
  });

  it("escrita: presente invalido recusa com erro; ausente/null passa", () => {
    expect(() => assertValidVagasQuantidade(2)).not.toThrow();
    expect(() => assertValidVagasQuantidade(undefined)).not.toThrow();
    expect(() => assertValidVagasQuantidade(null)).not.toThrow();
    expect(() => assertValidVagasQuantidade(0)).toThrow("Quantidade de vagas e invalida.");
    expect(() => assertValidVagasQuantidade(-1)).toThrow("Quantidade de vagas e invalida.");
    expect(() => assertValidVagasQuantidade(2.5)).toThrow("Quantidade de vagas e invalida.");
    expect(() => assertValidVagasQuantidade(Number.NaN)).toThrow("Quantidade de vagas e invalida.");
  });
});

describe("vagaQuantityExpiry onda10 — expiracao fail-closed", () => {
  it("leitura: string/Date validos viram Date; invalido vira ausencia", () => {
    const future = "2030-01-15T12:00:00.000Z";
    expect(sanitizeExpiresAt(future)?.toISOString()).toBe(future);
    const asDate = new Date(future);
    expect(sanitizeExpiresAt(asDate)).toBe(asDate);
    expect(sanitizeExpiresAt("nao-e-data")).toBeUndefined();
    expect(sanitizeExpiresAt("   ")).toBeUndefined();
    expect(sanitizeExpiresAt(new Date("lixo"))).toBeUndefined();
    expect(sanitizeExpiresAt(null)).toBeUndefined();
    expect(sanitizeExpiresAt(undefined)).toBeUndefined();
    expect(sanitizeExpiresAt(123)).toBeUndefined();
  });

  it("escrita: expiracao no passado ou igual a agora recusa; futura passa", () => {
    const now = new Date("2026-12-12T12:00:00.000Z");
    expect(() => assertValidExpiresAt(new Date("2026-12-13T12:00:00.000Z"), now)).not.toThrow();
    expect(() => assertValidExpiresAt(undefined, now)).not.toThrow();
    expect(() => assertValidExpiresAt(new Date("2026-12-11T12:00:00.000Z"), now)).toThrow(
      "Data de expiracao da vaga deve ser no futuro.",
    );
    expect(() => assertValidExpiresAt(new Date(now), now)).toThrow(
      "Data de expiracao da vaga deve ser no futuro.",
    );
  });
});

describe("vagaQuantityExpiry onda10 — fiacao e banco", () => {
  it("servicos publico e admin usam o saneador unico", () => {
    const pub = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    // Fusao onda 12: a leitura publica vive no mapper unico
    // (vagas.mapper.ts, usado pelo VagasService).
    const mapper = readFileSync("src/core/classifieds/jobs/services/vagas.mapper.ts", "utf8");
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(mapper).toContain("vagasQuantidade: sanitizeVagasQuantidade(raw.vagas_quantidade)");
    expect(mapper).toContain("expiresAt: sanitizeExpiresAt(raw.expires_at)");
    expect(pub).toContain("assertValidVagasQuantidade(vagaData.vagasQuantidade)");
    expect(pub).toContain("assertValidVagasQuantidade(updates.vagasQuantidade)");
    expect(pub).toContain("assertValidExpiresAt(expiresAt, new Date())");
    expect(admin).toContain("expiresAt: sanitizeExpiresAt(row.expires_at)");
  });

  it("migration NOT VALID + VALIDATE e auditoria cobrem quantidade e expiracao", () => {
    const notValid = readFileSync(
      "supabase/migrations/20261212613000_vagas_expiry_check_not_valid.sql",
      "utf8",
    );
    const validate = readFileSync(
      "supabase/migrations/20261212614000_vagas_quantity_expiry_validate_constraints.sql",
      "utf8",
    );
    const audit = readFileSync(
      "tools/supabase/audit-vagas-quantity-expiry-constraints.sql",
      "utf8",
    );
    expect(notValid).toContain("vagas_expires_at_after_created_at");
    expect(notValid).toContain("expires_at > created_at");
    expect(notValid.match(/\) NOT VALID;/g)).toHaveLength(1);
    for (const name of ["vagas_quantidade_positiva", "vagas_expires_at_after_created_at"]) {
      expect(validate).toContain(name);
      expect(audit).toContain(name);
    }
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("VAGAS_QUANTITY_EXPIRY_VALIDATE_BLOCKED");
    expect(audit).not.toMatch(/insert|update|delete/i);
  });
});
