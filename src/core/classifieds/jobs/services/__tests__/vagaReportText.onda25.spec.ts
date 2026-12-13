import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidVagaReportModerationStatus,
  assertValidVagaReportText,
  sanitizeVagaReportText,
  VAGA_REPORT_TEXT_MAX_LENGTH,
  VAGA_REPORT_TEXT_MIN_LENGTH,
} from "../VagaReportService";

/**
 * Onda 25 — textos e status da denuncia de vaga com portao no app.
 * O VagaReportService nunca passou pelas ondas 9–24: createReport
 * so validava o motivo e mandava a description com trim, sem
 * tamanho; updateReportStatus mandava status/admin_notes crus pra
 * RPC. O contrato existe no banco desde 20260529103000 (CHECK de
 * 3 a 1000 apos o trim em description E admin_notes; status em
 * pending/reviewed/resolved/dismissed) — mas so a RPC de criacao
 * (20260714118000) repete a regra da description; a de moderacao
 * NAO valida status nem admin_notes. Sem portao no app, texto de
 * 1–2 caracteres, texto gigante e status fora do conjunto so
 * morriam nas CHECKs da tabela, com o erro cru do banco (23514)
 * vazando. A leitura (mapReport) ainda espalhava description e
 * admin_notes crus da linha.
 * Nenhum numero novo: 3/1000 sao as CHECKs da propria tabela, o
 * mesmo teto 1000 do MAX_REPORT_DESCRIPTION usado na onda 18.
 */

const createMigration = readFileSync(
  "supabase/migrations/20260529103000_create_vaga_reports.sql",
  "utf8",
);
const hardenMigration = readFileSync(
  "supabase/migrations/20260714118000_harden_sensitive_report_commands.sql",
  "utf8",
);
const serviceSource = readFileSync(
  "src/core/classifieds/jobs/services/VagaReportService.ts",
  "utf8",
);

function functionBlock(source: string, startMarker: string): string {
  const start = source.indexOf(startMarker);
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = source.slice(start);
  const end = rest.indexOf("\n$$;", 10);
  return end === -1 ? rest : rest.slice(0, end);
}

describe("vagaReportText onda25 — contrato e o do proprio banco", () => {
  it("tetos 3/1000 travados contra as CHECKs de description e admin_notes", () => {
    expect(VAGA_REPORT_TEXT_MIN_LENGTH).toBe(3);
    expect(VAGA_REPORT_TEXT_MAX_LENGTH).toBe(1000);
    expect(createMigration).toContain("vaga_reports_description_length_check");
    expect(createMigration).toContain("vaga_reports_admin_notes_length_check");
    const checks = createMigration.match(
      /char_length\(trim\((?:description|admin_notes)\)\) BETWEEN 3 AND 1000/g,
    );
    expect(checks).toHaveLength(2);
  });

  it("a RPC de criacao valida a description; a de moderacao nao valida nada", () => {
    const createBlock = functionBlock(
      hardenMigration,
      "CREATE OR REPLACE FUNCTION private.create_vaga_report(",
    );
    expect(createBlock).toContain("invalid_vaga_report_description");
    expect(createBlock).toContain("NOT BETWEEN 3 AND 1000");

    const moderateBlock = functionBlock(
      hardenMigration,
      "CREATE OR REPLACE FUNCTION private.moderate_vaga_report(",
    );
    expect(moderateBlock).not.toContain("BETWEEN 3 AND 1000");
    expect(moderateBlock).not.toContain("p_status NOT IN");
    expect(moderateBlock).not.toContain("p_admin_notes IS NOT NULL");
  });
});

describe("vagaReportText onda25 — portao de escrita", () => {
  it("ausencia e branco sao legitimos (a coluna aceita NULL)", () => {
    expect(() => assertValidVagaReportText(undefined, "Campo")).not.toThrow();
    expect(() => assertValidVagaReportText(null, "Campo")).not.toThrow();
    expect(() => assertValidVagaReportText("   ", "Campo")).not.toThrow();
  });

  it("texto presente precisa de 3 a 1000 caracteres apos o trim", () => {
    expect(() => assertValidVagaReportText("ab", "Campo")).toThrow(
      "Campo precisa ter entre 3 e 1000 caracteres.",
    );
    expect(() => assertValidVagaReportText("  ab  ", "Campo")).toThrow();
    expect(() => assertValidVagaReportText("abc", "Campo")).not.toThrow();
    expect(() =>
      assertValidVagaReportText("a".repeat(1000), "Campo"),
    ).not.toThrow();
    expect(() =>
      assertValidVagaReportText("a".repeat(1001), "Campo"),
    ).toThrow();
    expect(() =>
      assertValidVagaReportText(123 as unknown as string, "Campo"),
    ).toThrow("Campo e invalido.");
  });

  it("status de moderacao presente precisa estar no conjunto da CHECK", () => {
    for (const status of ["reviewed", "resolved", "dismissed"]) {
      expect(() =>
        assertValidVagaReportModerationStatus(status),
      ).not.toThrow();
    }
    // "pending" e status de nascimento, nunca de moderacao.
    expect(() => assertValidVagaReportModerationStatus("pending")).toThrow(
      "Status de moderacao da denuncia e invalido.",
    );
    expect(() => assertValidVagaReportModerationStatus("arquivada")).toThrow();
    expect(() => assertValidVagaReportModerationStatus("")).toThrow();
  });
});

describe("vagaReportText onda25 — leitura fail-closed", () => {
  it("sanitize faz trim, branco vira ausencia e gigante corta no teto", () => {
    expect(sanitizeVagaReportText("  texto valido  ")).toBe("texto valido");
    expect(sanitizeVagaReportText("   ")).toBeNull();
    expect(sanitizeVagaReportText(null)).toBeNull();
    expect(sanitizeVagaReportText(undefined)).toBeNull();
    expect(sanitizeVagaReportText(123)).toBeNull();
    expect(sanitizeVagaReportText("a".repeat(1500))).toHaveLength(1000);
  });
});

describe("vagaReportText onda25 — fiacao no servico", () => {
  it("createReport e updateReportStatus julgam antes da RPC", () => {
    expect(serviceSource).toContain(
      'assertValidVagaReportText(input.description, "A descricao da denuncia")',
    );
    expect(serviceSource).toContain(
      "assertValidVagaReportModerationStatus(status)",
    );
    expect(serviceSource).toContain(
      'assertValidVagaReportText(adminNotes, "As notas da moderacao")',
    );
    const createIdx = serviceSource.indexOf("assertValidVagaReportText(input.description");
    const createRpcIdx = serviceSource.indexOf('supabase.rpc("create_vaga_report"');
    expect(createIdx).toBeGreaterThanOrEqual(0);
    expect(createIdx).toBeLessThan(createRpcIdx);
    const statusIdx = serviceSource.indexOf("assertValidVagaReportModerationStatus(status)");
    const moderateRpcIdx = serviceSource.indexOf('supabase.rpc("moderate_vaga_report"');
    expect(statusIdx).toBeGreaterThanOrEqual(0);
    expect(statusIdx).toBeLessThan(moderateRpcIdx);
  });

  it("mapReport saneia description e admin_notes na leitura", () => {
    expect(serviceSource).toContain(
      "description: sanitizeVagaReportText(row.description)",
    );
    expect(serviceSource).toContain(
      "admin_notes: sanitizeVagaReportText(row.admin_notes)",
    );
  });
});
