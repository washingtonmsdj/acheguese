import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 23 — portão de escrita da denúncia de alerta
// (AlertModerationService.reportAlert).
//
// A auditoria: o insert gravava alert_id e reason crus — o motivo
// era só tipo TS (fora do conjunto, nenhuma fila de moderação casa)
// e o id malformado só morria no erro cru do Postgres (22P02). O
// conjunto é a lista runtime única do domínio
// (ALERT_REPORT_REASON_VALUES, onda 18), consumida por schema, portão
// e rótulos. A elegibilidade segue no trigger do banco (20260713131000).

const insertCalls: Array<{ table: string; payload: unknown }> = [];

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => ({
      insert: (payload: unknown) => {
        insertCalls.push({ table, payload });
        return Promise.resolve({ error: null });
      },
    }),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import {
  assertValidAlertReportId,
  assertValidAlertReportReason,
} from "../alertReportWriteGate";
import { ALERT_REPORT_REASON_VALUES } from "../domain/types";
import { alertModerationService } from "./AlertModerationService";
import { ALERT_REPORT_REASON_LABELS } from "../config/alertConfig";

const ALERT_ID = "44444444-4444-4444-8444-444444444444";

describe("alertReportWriteGate — puros", () => {
  it("conjunto = lista do domínio = schema = rótulos do config", () => {
    expect([...ALERT_REPORT_REASON_VALUES].sort()).toEqual(
      Object.keys(ALERT_REPORT_REASON_LABELS).sort(),
    );
    const schema = readFileSync(
      "src/core/community/alerts/schemas/alertSchema.ts",
      "utf8",
    );
    expect(schema).toContain("ALERT_REPORT_REASON_VALUES");
    for (const reason of ALERT_REPORT_REASON_VALUES) {
      expect(schema).not.toContain(`"${reason}"`);
    }
    expect(ALERT_REPORT_REASON_VALUES).toHaveLength(7);
  });

  it("motivo: só o conjunto fechado", () => {
    for (const reason of ALERT_REPORT_REASON_VALUES) {
      expect(assertValidAlertReportReason(reason)).toBe(reason);
    }
    expect(() => assertValidAlertReportReason("motivo-inventado")).toThrow();
    expect(() => assertValidAlertReportReason("")).toThrow();
    expect(() => assertValidAlertReportReason(undefined)).toThrow();
  });

  it("alert_id: só UUID", () => {
    expect(assertValidAlertReportId(ALERT_ID)).toBe(ALERT_ID);
    expect(() => assertValidAlertReportId("nao-e-uuid")).toThrow();
    expect(() => assertValidAlertReportId("")).toThrow();
  });
});

describe("AlertModerationService.reportAlert — escrita julgada antes do insert", () => {
  beforeEach(() => {
    insertCalls.length = 0;
  });

  it("denúncia válida grava alert_id e motivo julgados", async () => {
    const ok = await alertModerationService.reportAlert({
      alert_id: ALERT_ID,
      reason: "spam",
    });
    expect(ok).toBe(true);
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0].table).toBe("community_alert_reports");
    expect(insertCalls[0].payload).toEqual({
      alert_id: ALERT_ID,
      reason: "spam",
    });
  });

  it("denúncia suja NÃO grava (motivo fora do conjunto, id inválido)", async () => {
    for (const payload of [
      { alert_id: ALERT_ID, reason: "motivo-inventado" },
      { alert_id: ALERT_ID, reason: "" },
      { alert_id: "nao-e-uuid", reason: "spam" },
      { alert_id: "", reason: "spam" },
    ]) {
      // Onda 291B: payload inválido rejeita (erro ≠ já-denunciado).
      await expect(
        alertModerationService.reportAlert(payload as never),
      ).rejects.toThrow();
    }
    expect(insertCalls).toHaveLength(0);
  });
});

describe("fiação — o serviço julga pelos puros", () => {
  const serviceSource = readFileSync(
    "src/core/community/alerts/services/AlertModerationService.ts",
    "utf8",
  );

  it("reportAlert passa pelo portão antes do insert", () => {
    expect(serviceSource).toContain("assertValidAlertReportId");
    expect(serviceSource).toContain("assertValidAlertReportReason");
  });
});
