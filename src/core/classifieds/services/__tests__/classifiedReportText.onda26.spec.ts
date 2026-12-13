import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidClassifiedReportModerationStatus,
  assertValidClassifiedReportText,
  sanitizeClassifiedReportText,
  CLASSIFIED_REPORT_ADMIN_NOTES_MAX_LENGTH,
  CLASSIFIED_REPORT_DESCRIPTION_MAX_LENGTH,
  CLASSIFIED_REPORT_TEXT_MIN_LENGTH,
} from "../ClassifiedReportService";

/**
 * Onda 26 — textos e status da denuncia de classificado com portao
 * no app (a mesma auditoria da onda 25 no VagaReportService).
 * O ClassifiedReportService so validava o motivo: createReport
 * mandava a description com trim, sem tamanho; updateReportStatus
 * mandava status/admin_notes crus pra RPC; mapReport espalhava
 * description e admin_notes crus da linha (o status ja era
 * parseado desde as ondas de classificados).
 * O contrato existe no banco: status na CHECK de 20260529102000
 * (pending/reviewed/resolved/dismissed) e textos nas CHECKs de
 * 20260714118000 — 3 a 1000 apos o trim na description, 3 a 2000
 * nas admin_notes — validadas no G5 (20260830040754). So que a RPC
 * de criacao repete a regra da description e a de moderacao NAO
 * valida nem status nem admin_notes: sem portao no app, texto de
 * 1–2 caracteres, texto gigante e status fora do conjunto so
 * morriam nas CHECKs da tabela ou no erro codificado do trigger,
 * vazando erro cru do banco pro admin/denunciante.
 * Nenhum numero novo: 3/1000/2000 sao as CHECKs da propria tabela —
 * diferente da vaga (onda 25), aqui os dois textos tem tetos
 * diferentes, por isso o teto e parametro do portao.
 */

const createMigration = readFileSync(
  "supabase/migrations/20260529102000_harden_classified_reports.sql",
  "utf8",
);
const hardenMigration = readFileSync(
  "supabase/migrations/20260714118000_harden_sensitive_report_commands.sql",
  "utf8",
);
const validateMigration = readFileSync(
  "supabase/migrations/20260830040754_validate_existing_public_constraints_g5.sql",
  "utf8",
);
const serviceSource = readFileSync(
  "src/core/classifieds/services/ClassifiedReportService.ts",
  "utf8",
);

function functionBlock(source: string, startMarker: string): string {
  const start = source.indexOf(startMarker);
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = source.slice(start);
  const end = rest.indexOf("\n$$;", 10);
  return end === -1 ? rest : rest.slice(0, end);
}

describe("classifiedReportText onda26 — contrato e o do proprio banco", () => {
  it("tetos 3/1000 (description) e 3/2000 (admin_notes) travados contra as CHECKs", () => {
    expect(CLASSIFIED_REPORT_TEXT_MIN_LENGTH).toBe(3);
    expect(CLASSIFIED_REPORT_DESCRIPTION_MAX_LENGTH).toBe(1000);
    expect(CLASSIFIED_REPORT_ADMIN_NOTES_MAX_LENGTH).toBe(2000);
    expect(hardenMigration).toContain(
      "classified_reports_description_length_check",
    );
    expect(hardenMigration).toContain(
      "classified_reports_admin_notes_length_check",
    );
    expect(hardenMigration).toContain(
      "char_length(trim(description)) BETWEEN 3 AND 1000",
    );
    expect(hardenMigration).toContain(
      "char_length(trim(admin_notes)) BETWEEN 3 AND 2000",
    );
  });

  it("as duas CHECKs de texto ja foram validadas no G5 (sem ciclo pendente)", () => {
    expect(validateMigration).toContain(
      "VALIDATE CONSTRAINT classified_reports_description_length_check",
    );
    expect(validateMigration).toContain(
      "VALIDATE CONSTRAINT classified_reports_admin_notes_length_check",
    );
  });

  it("status da CHECK fica em pending/reviewed/resolved/dismissed", () => {
    expect(createMigration).toContain("classified_reports_status_check");
    expect(createMigration).toContain(
      "status IN ('pending', 'reviewed', 'resolved', 'dismissed')",
    );
  });

  it("a RPC de criacao valida a description; a de moderacao nao valida nada", () => {
    const createBlock = functionBlock(
      hardenMigration,
      "CREATE OR REPLACE FUNCTION private.create_classified_report(",
    );
    expect(createBlock).toContain("invalid_classified_report_description");
    expect(createBlock).toContain("NOT BETWEEN 3 AND 1000");

    const moderateBlock = functionBlock(
      hardenMigration,
      "CREATE OR REPLACE FUNCTION private.moderate_classified_report(",
    );
    expect(moderateBlock).not.toContain("BETWEEN 3 AND");
    expect(moderateBlock).not.toContain("char_length");
    expect(moderateBlock).not.toContain("p_status NOT IN");
    expect(moderateBlock).not.toContain("p_admin_notes IS NOT NULL");
  });
});

describe("classifiedReportText onda26 — portao de escrita", () => {
  it("ausencia e branco sao legitimos (as colunas aceitam NULL)", () => {
    expect(() =>
      assertValidClassifiedReportText(undefined, "Campo", 1000),
    ).not.toThrow();
    expect(() =>
      assertValidClassifiedReportText(null, "Campo", 1000),
    ).not.toThrow();
    expect(() =>
      assertValidClassifiedReportText("   ", "Campo", 1000),
    ).not.toThrow();
  });

  it("description presente precisa de 3 a 1000 caracteres apos o trim", () => {
    expect(() =>
      assertValidClassifiedReportText("ab", "A descricao da denuncia", 1000),
    ).toThrow("A descricao da denuncia precisa ter entre 3 e 1000 caracteres.");
    expect(() =>
      assertValidClassifiedReportText("  ab  ", "Campo", 1000),
    ).toThrow();
    expect(() =>
      assertValidClassifiedReportText("abc", "Campo", 1000),
    ).not.toThrow();
    expect(() =>
      assertValidClassifiedReportText("a".repeat(1000), "Campo", 1000),
    ).not.toThrow();
    expect(() =>
      assertValidClassifiedReportText("a".repeat(1001), "Campo", 1000),
    ).toThrow();
    expect(() =>
      assertValidClassifiedReportText(123 as unknown as string, "Campo", 1000),
    ).toThrow("Campo e invalido.");
  });

  it("admin_notes presente precisa de 3 a 2000 caracteres apos o trim", () => {
    expect(() =>
      assertValidClassifiedReportText("a".repeat(1001), "Campo", 2000),
    ).not.toThrow();
    expect(() =>
      assertValidClassifiedReportText("a".repeat(2000), "Campo", 2000),
    ).not.toThrow();
    expect(() =>
      assertValidClassifiedReportText(
        "a".repeat(2001),
        "As notas da moderacao",
        2000,
      ),
    ).toThrow("As notas da moderacao precisa ter entre 3 e 2000 caracteres.");
  });

  it("status de moderacao presente precisa estar no conjunto da CHECK", () => {
    for (const status of ["reviewed", "resolved", "dismissed"]) {
      expect(() =>
        assertValidClassifiedReportModerationStatus(status),
      ).not.toThrow();
    }
    // "pending" e status de nascimento, nunca de moderacao.
    expect(() =>
      assertValidClassifiedReportModerationStatus("pending"),
    ).toThrow("Status de moderacao da denuncia e invalido.");
    expect(() =>
      assertValidClassifiedReportModerationStatus("arquivada"),
    ).toThrow();
    expect(() => assertValidClassifiedReportModerationStatus("")).toThrow();
  });
});

describe("classifiedReportText onda26 — leitura fail-closed", () => {
  it("sanitize faz trim, branco vira ausencia e gigante corta no teto do campo", () => {
    expect(sanitizeClassifiedReportText("  texto valido  ", 1000)).toBe(
      "texto valido",
    );
    expect(sanitizeClassifiedReportText("   ", 1000)).toBeNull();
    expect(sanitizeClassifiedReportText(null, 1000)).toBeNull();
    expect(sanitizeClassifiedReportText(undefined, 1000)).toBeNull();
    expect(sanitizeClassifiedReportText(123, 1000)).toBeNull();
    expect(sanitizeClassifiedReportText("a".repeat(1500), 1000)).toHaveLength(
      1000,
    );
    expect(sanitizeClassifiedReportText("a".repeat(1500), 2000)).toHaveLength(
      1500,
    );
    expect(sanitizeClassifiedReportText("a".repeat(2500), 2000)).toHaveLength(
      2000,
    );
  });
});

describe("classifiedReportText onda26 — fiacao no servico", () => {
  it("createReport e updateReportStatus julgam antes da RPC", () => {
    expect(serviceSource).toContain('"A descricao da denuncia"');
    expect(serviceSource).toContain(
      "assertValidClassifiedReportModerationStatus(status)",
    );
    expect(serviceSource).toContain('"As notas da moderacao"');
    const createIdx = serviceSource.indexOf(
      "assertValidClassifiedReportText(",
    );
    const createRpcIdx = serviceSource.indexOf(
      'supabase.rpc("create_classified_report"',
    );
    expect(createIdx).toBeGreaterThanOrEqual(0);
    expect(createIdx).toBeLessThan(createRpcIdx);
    const statusIdx = serviceSource.indexOf(
      "assertValidClassifiedReportModerationStatus(status)",
    );
    const moderateRpcIdx = serviceSource.indexOf(
      'supabase.rpc("moderate_classified_report"',
    );
    expect(statusIdx).toBeGreaterThanOrEqual(0);
    expect(statusIdx).toBeLessThan(moderateRpcIdx);
  });

  it("mapReport saneia description e admin_notes na leitura", () => {
    expect(serviceSource).toContain(
      "description: sanitizeClassifiedReportText(",
    );
    expect(serviceSource).toContain(
      "admin_notes: sanitizeClassifiedReportText(",
    );
    expect(serviceSource).toContain("CLASSIFIED_REPORT_DESCRIPTION_MAX_LENGTH");
    expect(serviceSource).toContain("CLASSIFIED_REPORT_ADMIN_NOTES_MAX_LENGTH");
  });
});
