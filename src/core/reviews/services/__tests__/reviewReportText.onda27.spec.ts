import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidReviewReportModerationStatus,
  assertValidReviewReportText,
  sanitizeReviewReportText,
  REVIEW_REPORT_DESCRIPTION_MAX_LENGTH,
  REVIEW_REPORT_MODERATOR_NOTES_MAX_LENGTH,
  REVIEW_REPORT_TEXT_MIN_LENGTH,
} from "../ReviewEngagementService";

/**
 * Onda 27 — textos e status da denuncia de avaliacao com portao
 * no app (a mesma auditoria das ondas 25/26 nos servicos de
 * denuncia de vaga e de classificado).
 * O ReviewEngagementService so tinha o caminho de criacao e ele
 * mandava a description com trim, sem tamanho nenhum — e a
 * moderacao nem existia no servico, apesar da RPC
 * moderate_review_report existir no banco sem validar nada.
 * O contrato existe no banco: status e motivo nas CHECKs de
 * 20260425040000 (pending/reviewed/accepted/rejected;
 * spam/offensive/fake/inappropriate/other) e textos nas CHECKs de
 * 20260714118000 — 3 a 1000 apos o trim na description, 3 a 2000
 * nas moderator_notes — validadas no G5 (20260830040754). So que a
 * RPC de criacao repete a regra da description e a de moderacao
 * NAO valida nem status nem moderator_notes: sem portao no app,
 * texto de 1–2 caracteres, texto gigante e status fora do conjunto
 * so morriam nas CHECKs da tabela ou no erro codificado do
 * trigger de guarda (22023), vazando erro cru do banco.
 * Diferente da vaga/classificado (onda 25/26), o conjunto de
 * moderacao aqui e reviewed/accepted/rejected — "resolved" e
 * "dismissed" NAO existem neste dominio; pending e nascimento.
 * Nenhum numero novo: 3/1000/2000 sao as CHECKs da propria tabela.
 */

const createMigration = readFileSync(
  "supabase/migrations/20260425040000_fix_reviews_rpc_is_verified.sql",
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
  "src/core/reviews/services/ReviewEngagementService.ts",
  "utf8",
);

function functionBlock(source: string, startMarker: string): string {
  const start = source.indexOf(startMarker);
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = source.slice(start);
  const end = rest.indexOf("\n$$;", 10);
  return end === -1 ? rest : rest.slice(0, end);
}

describe("reviewReportText onda27 — contrato e o do proprio banco", () => {
  it("tetos 3/1000 (description) e 3/2000 (moderator_notes) travados contra as CHECKs", () => {
    expect(REVIEW_REPORT_TEXT_MIN_LENGTH).toBe(3);
    expect(REVIEW_REPORT_DESCRIPTION_MAX_LENGTH).toBe(1000);
    expect(REVIEW_REPORT_MODERATOR_NOTES_MAX_LENGTH).toBe(2000);
    expect(hardenMigration).toContain(
      "review_reports_description_length_check",
    );
    expect(hardenMigration).toContain(
      "review_reports_moderator_notes_length_check",
    );
    expect(hardenMigration).toContain(
      "char_length(trim(description)) BETWEEN 3 AND 1000",
    );
    expect(hardenMigration).toContain(
      "char_length(trim(moderator_notes)) BETWEEN 3 AND 2000",
    );
  });

  it("as duas CHECKs de texto ja foram validadas no G5 (sem ciclo pendente)", () => {
    expect(validateMigration).toContain(
      "VALIDATE CONSTRAINT review_reports_description_length_check",
    );
    expect(validateMigration).toContain(
      "VALIDATE CONSTRAINT review_reports_moderator_notes_length_check",
    );
  });

  it("status e motivo ficam nas CHECKs da criacao da tabela", () => {
    expect(createMigration).toContain(
      "status IN ('pending','reviewed','accepted','rejected')",
    );
    expect(createMigration).toContain(
      "reason IN ('spam','offensive','fake','inappropriate','other')",
    );
  });

  it("a RPC de criacao valida a description; a de moderacao nao valida nada", () => {
    const createBlock = functionBlock(
      hardenMigration,
      "CREATE OR REPLACE FUNCTION private.create_review_report(",
    );
    expect(createBlock).toContain("invalid_review_report_description");
    expect(createBlock).toContain("NOT BETWEEN 3 AND 1000");

    const moderateBlock = functionBlock(
      hardenMigration,
      "CREATE OR REPLACE FUNCTION private.moderate_review_report(",
    );
    expect(moderateBlock).not.toContain("BETWEEN 3 AND");
    expect(moderateBlock).not.toContain("char_length");
    expect(moderateBlock).not.toContain("p_status NOT IN");
    expect(moderateBlock).not.toContain("p_moderator_notes IS NOT NULL");
  });

  it("o trigger de guarda so aceita reviewed/accepted/rejected na moderacao", () => {
    const guardBlock = functionBlock(
      hardenMigration,
      "CREATE OR REPLACE FUNCTION private.guard_review_report_write()",
    );
    expect(guardBlock).toContain(
      "NEW.status NOT IN ('reviewed', 'accepted', 'rejected')",
    );
    expect(guardBlock).toContain("invalid_review_report_status");
  });
});

describe("reviewReportText onda27 — portao de escrita", () => {
  it("ausencia e branco sao legitimos (as colunas aceitam NULL)", () => {
    expect(() =>
      assertValidReviewReportText(undefined, "Campo", 1000),
    ).not.toThrow();
    expect(() =>
      assertValidReviewReportText(null, "Campo", 1000),
    ).not.toThrow();
    expect(() =>
      assertValidReviewReportText("   ", "Campo", 1000),
    ).not.toThrow();
  });

  it("description presente precisa de 3 a 1000 caracteres apos o trim", () => {
    expect(() =>
      assertValidReviewReportText("ab", "A descricao da denuncia", 1000),
    ).toThrow("A descricao da denuncia precisa ter entre 3 e 1000 caracteres.");
    expect(() =>
      assertValidReviewReportText("  ab  ", "Campo", 1000),
    ).toThrow();
    expect(() =>
      assertValidReviewReportText("abc", "Campo", 1000),
    ).not.toThrow();
    expect(() =>
      assertValidReviewReportText("a".repeat(1000), "Campo", 1000),
    ).not.toThrow();
    expect(() =>
      assertValidReviewReportText("a".repeat(1001), "Campo", 1000),
    ).toThrow();
    expect(() =>
      assertValidReviewReportText(123 as unknown as string, "Campo", 1000),
    ).toThrow("Campo e invalido.");
  });

  it("moderator_notes presente precisa de 3 a 2000 caracteres apos o trim", () => {
    expect(() =>
      assertValidReviewReportText("a".repeat(1001), "Campo", 2000),
    ).not.toThrow();
    expect(() =>
      assertValidReviewReportText("a".repeat(2000), "Campo", 2000),
    ).not.toThrow();
    expect(() =>
      assertValidReviewReportText("a".repeat(2001), "As notas da moderacao", 2000),
    ).toThrow("As notas da moderacao precisa ter entre 3 e 2000 caracteres.");
  });

  it("status de moderacao precisa estar no conjunto do trigger de guarda", () => {
    for (const status of ["reviewed", "accepted", "rejected"]) {
      expect(() =>
        assertValidReviewReportModerationStatus(status),
      ).not.toThrow();
    }
    // "pending" e status de nascimento, nunca de moderacao.
    expect(() => assertValidReviewReportModerationStatus("pending")).toThrow(
      "Status de moderacao da denuncia e invalido.",
    );
    // "resolved"/"dismissed" sao da vaga/classificado, nao deste dominio.
    expect(() => assertValidReviewReportModerationStatus("resolved")).toThrow();
    expect(() => assertValidReviewReportModerationStatus("dismissed")).toThrow();
    expect(() => assertValidReviewReportModerationStatus("")).toThrow();
  });
});

describe("reviewReportText onda27 — leitura fail-closed", () => {
  it("sanitize faz trim, branco vira ausencia e gigante corta no teto do campo", () => {
    expect(sanitizeReviewReportText("  texto valido  ", 1000)).toBe(
      "texto valido",
    );
    expect(sanitizeReviewReportText("   ", 1000)).toBeNull();
    expect(sanitizeReviewReportText(null, 1000)).toBeNull();
    expect(sanitizeReviewReportText(undefined, 1000)).toBeNull();
    expect(sanitizeReviewReportText(123, 1000)).toBeNull();
    expect(sanitizeReviewReportText("a".repeat(1500), 1000)).toHaveLength(1000);
    expect(sanitizeReviewReportText("a".repeat(1500), 2000)).toHaveLength(1500);
    expect(sanitizeReviewReportText("a".repeat(2500), 2000)).toHaveLength(2000);
  });
});

describe("reviewReportText onda27 — fiacao no servico", () => {
  it("reportReview e moderateReport julgam antes da RPC", () => {
    expect(serviceSource).toContain('"A descricao da denuncia"');
    expect(serviceSource).toContain(
      "assertValidReviewReportModerationStatus(input.status)",
    );
    expect(serviceSource).toContain('"As notas da moderacao"');
    const createIdx = serviceSource.indexOf("assertValidReviewReportText(");
    const createRpcIdx = serviceSource.indexOf(
      'supabase.rpc("create_review_report"',
    );
    expect(createIdx).toBeGreaterThanOrEqual(0);
    expect(createIdx).toBeLessThan(createRpcIdx);
    const statusIdx = serviceSource.indexOf(
      "assertValidReviewReportModerationStatus(input.status)",
    );
    const moderateRpcIdx = serviceSource.indexOf(
      'supabase.rpc("moderate_review_report"',
    );
    expect(statusIdx).toBeGreaterThanOrEqual(0);
    expect(statusIdx).toBeLessThan(moderateRpcIdx);
  });

  it("mapReviewReport saneia description e moderator_notes na leitura", () => {
    expect(serviceSource).toContain("description: sanitizeReviewReportText(");
    expect(serviceSource).toContain(
      "moderator_notes: sanitizeReviewReportText(",
    );
    expect(serviceSource).toContain("REVIEW_REPORT_DESCRIPTION_MAX_LENGTH");
    expect(serviceSource).toContain("REVIEW_REPORT_MODERATOR_NOTES_MAX_LENGTH");
  });
});
