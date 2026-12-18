import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// Onda 18 (Comunidade C) — started_at_approx e motivo de denúncia têm
// UMA lista runtime cada, no domínio (mesmo padrão da categoria, onda 16).
// Antes: AlertStartedApprox/AlertReportReason eram unions sem lista, e a
// enumeração vivia repetida em VALID_STARTED_APPROX/VALID_REPORT_REASONS
// (alertSchema), ALERT_REPORT_REASONS (alertReportWriteGate) e nas chaves
// dos labels (alertConfig). Valor novo numa lista sem as outras = schema
// aceita e o portão de escrita rejeita (ou o inverso), sem o compilador
// reclamar. Sem CHECK SQL dos dois conjuntos: o cliente é o único
// executor, então a fonte única precisa ser executável.

import {
  ALERT_REPORT_REASON_VALUES,
  ALERT_STARTED_APPROX_VALUES,
} from "../domain/types";
import {
  ALERT_REPORT_REASON_LABELS,
  ALERT_STARTED_APPROX_LABELS,
} from "../config/alertConfig";
import { createAlertReportSchema, createAlertSchema } from "./alertSchema";
import { assertValidAlertReportReason } from "../alertReportWriteGate";

const ALERT_ID = "00000000-0000-4000-8000-000000000001";

const payload = (started_at_approx: string) => ({
  category: "risco_na_via",
  location_id: ALERT_ID,
  description: "Relato observável do ocorrido no local agora",
  seen_personally: true,
  started_at_approx,
  is_happening_now: true,
  still_risky: true,
  confirm_real: true,
  confirm_no_ops: true,
  confirm_consequences: true,
});

describe("alertSchema — listas runtime únicas (SSOT domínio)", () => {
  it("labels cobrem exatamente as listas, na mesma ordem", () => {
    expect(Object.keys(ALERT_STARTED_APPROX_LABELS)).toEqual([
      ...ALERT_STARTED_APPROX_VALUES,
    ]);
    expect(Object.keys(ALERT_REPORT_REASON_LABELS)).toEqual([
      ...ALERT_REPORT_REASON_VALUES,
    ]);
  });

  it("schema aceita cada started_at_approx da lista e rejeita inventado", () => {
    for (const value of ALERT_STARTED_APPROX_VALUES) {
      expect(createAlertSchema.safeParse(payload(value)).success).toBe(true);
    }
    expect(createAlertSchema.safeParse(payload("yesterday")).success).toBe(
      false,
    );
  });

  it("schema e portão de escrita aceitam os mesmos motivos, só os da lista", () => {
    for (const reason of ALERT_REPORT_REASON_VALUES) {
      expect(
        createAlertReportSchema.safeParse({ alert_id: ALERT_ID, reason })
          .success,
      ).toBe(true);
      expect(assertValidAlertReportReason(reason)).toBe(reason);
    }
    expect(
      createAlertReportSchema.safeParse({
        alert_id: ALERT_ID,
        reason: "motivo-inventado",
      }).success,
    ).toBe(false);
    expect(() => assertValidAlertReportReason("motivo-inventado")).toThrow();
  });

  it("schema e portão consomem a lista do domínio, sem reenumerar", () => {
    const schema = readFileSync(
      "src/core/community/alerts/schemas/alertSchema.ts",
      "utf8",
    );
    const gate = readFileSync(
      "src/core/community/alerts/alertReportWriteGate.ts",
      "utf8",
    );
    expect(schema).toContain("ALERT_STARTED_APPROX_VALUES");
    expect(schema).toContain("ALERT_REPORT_REASON_VALUES");
    expect(gate).toContain("ALERT_REPORT_REASON_VALUES");
    for (const literal of [
      ...ALERT_STARTED_APPROX_VALUES,
      ...ALERT_REPORT_REASON_VALUES,
    ]) {
      expect(schema).not.toContain(`"${literal}"`);
      expect(gate).not.toContain(`"${literal}"`);
    }
  });
});
