import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 291B — denúncia de alerta: erro ≠ duplicado ≠ sucesso.
// Antes todo desfecho que não era sucesso virava `false` (erro de
// rede/RLS, payload inválido e já-denunciado indistinguíveis) e o
// diálogo engolia a falha em silêncio. Agora: sucesso=true,
// já-denunciado (23505)=false, qualquer outro erro rejeita.

let insertError: { code?: string; message: string } | null = null;
const insertCalls: unknown[] = [];

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      insert: (payload: unknown) => {
        insertCalls.push(payload);
        return Promise.resolve({ error: insertError });
      },
    }),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { alertModerationService } from "./AlertModerationService";

const ALERT_ID = "44444444-4444-4444-8444-444444444444";

describe("AlertModerationService.reportAlert — desfechos honestos", () => {
  beforeEach(() => {
    insertError = null;
    insertCalls.length = 0;
  });

  it("sucesso resolve true", async () => {
    await expect(
      alertModerationService.reportAlert({ alert_id: ALERT_ID, reason: "spam" }),
    ).resolves.toBe(true);
    expect(insertCalls).toHaveLength(1);
  });

  it("já denunciado (23505) resolve false, sem fingir nova denúncia", async () => {
    insertError = { code: "23505", message: "duplicate key" };
    await expect(
      alertModerationService.reportAlert({ alert_id: ALERT_ID, reason: "spam" }),
    ).resolves.toBe(false);
  });

  it("erro do banco rejeita em vez de virar false silencioso", async () => {
    insertError = { code: "42501", message: "permission denied" };
    await expect(
      alertModerationService.reportAlert({ alert_id: ALERT_ID, reason: "spam" }),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("payload inválido rejeita e não chama o insert", async () => {
    await expect(
      alertModerationService.reportAlert({
        alert_id: "nao-e-uuid",
        reason: "spam",
      } as never),
    ).rejects.toThrow();
    await expect(
      alertModerationService.reportAlert({
        alert_id: ALERT_ID,
        reason: "motivo-inventado",
      } as never),
    ).rejects.toThrow();
    expect(insertCalls).toHaveLength(0);
  });
});
