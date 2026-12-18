import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

// Onda 20 (Comunidade C) — AlertRpcError tem UMA lista runtime, no
// domínio (mesmo padrão de categoria/started/motivo/status, ondas
// 16/18/19). Antes era union sem lista e divergia do servidor: a
// definição vigente de create_community_alert (migration
// 20260713151000, a última CREATE OR REPLACE completa; 20260825234632
// só troca o resolvedor de perfil) devolve location_must_be_locality,
// verified_residence_required e invalid_title_length, que não estavam
// na union nem em RPC_ERROR_MESSAGES — o modal caía no genérico
// "Erro ao criar alerta." justamente no gate de residência verificada.
// No sentido inverso, phone_not_verified/account_too_new/
// blocked_content não têm produtor em nenhum lugar do repo e
// location_must_be_district só existe na migration substituída
// 20260419141000. Como as migrations seguem pendentes (#660) e a
// versão aplicada no banco não está certificada, a lista é o
// superconjunto: códigos do servidor vigente + legados, até o #660
// certificar qual definição está aplicada.

vi.mock("../services/CommunityAlertService", () => ({
  communityAlertService: { createAlert: vi.fn() },
}));

import { ALERT_RPC_ERROR_VALUES } from "../domain/types";
import { RPC_ERROR_MESSAGES } from "./useCreateAlert";

const SERVER_CODES = [
  "not_authenticated",
  "profile_not_found",
  "location_not_found",
  "location_id_required",
  "location_must_be_locality",
  "verified_residence_required",
  "invalid_category",
  "invalid_title_length",
  "invalid_description_length",
  "rate_limit_exceeded",
  "duplicate_alert",
  "internal_error",
];

const LEGACY_CODES = [
  "phone_not_verified",
  "account_too_new",
  "location_must_be_district",
  "blocked_content",
];

describe("AlertRpcError SSOT (onda 20)", () => {
  it("lista runtime é o superconjunto servidor vigente + legado, sem duplicar", () => {
    expect([...ALERT_RPC_ERROR_VALUES].sort()).toEqual(
      [...SERVER_CODES, ...LEGACY_CODES].sort(),
    );
    expect(new Set(ALERT_RPC_ERROR_VALUES).size).toBe(
      ALERT_RPC_ERROR_VALUES.length,
    );
  });

  it("mensagens cobrem exatamente a lista, nenhuma vazia", () => {
    expect(Object.keys(RPC_ERROR_MESSAGES)).toEqual([
      ...ALERT_RPC_ERROR_VALUES,
    ]);
    for (const message of Object.values(RPC_ERROR_MESSAGES)) {
      expect(message.trim().length).toBeGreaterThan(0);
    }
  });

  it("códigos que o servidor devolve têm mensagem específica, não o genérico", () => {
    expect(RPC_ERROR_MESSAGES.verified_residence_required).toContain(
      "residência verificada",
    );
    expect(RPC_ERROR_MESSAGES.location_must_be_locality).toContain("bairro");
    expect(RPC_ERROR_MESSAGES.invalid_title_length).toContain("Título");
    for (const code of SERVER_CODES) {
      expect(
        RPC_ERROR_MESSAGES[code as keyof typeof RPC_ERROR_MESSAGES],
      ).not.toBe("Erro ao criar alerta.");
    }
  });

  it("todo código 'error' da migration vigente está na lista do domínio", () => {
    const migration = readFileSync(
      "supabase/migrations/20260713151000_fix_community_alert_create_audit_contract.sql",
      "utf8",
    );
    const emitted = [
      ...migration.matchAll(/'error',\s*'([a-z_]+)'/g),
    ].map((match) => match[1]);
    expect(new Set(emitted)).toEqual(new Set(SERVER_CODES));
    for (const code of emitted) {
      expect(ALERT_RPC_ERROR_VALUES).toContain(code);
    }
  });
});
