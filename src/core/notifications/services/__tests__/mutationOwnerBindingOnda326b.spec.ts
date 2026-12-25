import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 326B: as leituras de lista ganharam amarra de dono na fronteira do
// serviço (312B) e os DMs também (309B-311B), mas as mutations de push/e-mail
// confiavam no userId do chamador: com troca de conta na mesma aba, o id
// capturado pela conta A era enviado com a sessão da conta B — subscribe
// ainda criava a inscrição no navegador antes de a Edge rejeitar (rollback),
// e sendTest/sendEmail disparavam a chamada em nome de outra conta.
// A fronteira do serviço confere a sessão antes de qualquer efeito.

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const state = vi.hoisted(() => ({
  sessionUserId: null as string | null,
  invoke: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { functions: { invoke: state.invoke } },
  readSupabaseFunctionHttpErrorBody: vi.fn(async () => null),
  resolveSupabaseFunctionErrorMessage: vi.fn(async () => null),
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {
    getCurrentUser: vi.fn(async () =>
      state.sessionUserId ? { id: state.sessionUserId } : null,
    ),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { PushService } from "../PushService";
import { EmailService } from "../EmailService";

describe("mutations push/e-mail amarradas ao dono da sessão (onda 326b)", () => {
  beforeEach(() => {
    state.sessionUserId = OWNER;
    state.invoke.mockReset();
  });

  it("subscribe de outra conta falha sem pedir permissão nem chamar a Edge", async () => {
    const requestPermission = vi.fn(async () => "granted" as NotificationPermission);
    vi.stubGlobal("Notification", { permission: "default", requestPermission });

    const result = await PushService.subscribe(OTHER);

    expect(result.success).toBe(false);
    expect(requestPermission).not.toHaveBeenCalled();
    expect(state.invoke).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("sendTestNotification de outra conta falha sem chamar a Edge", async () => {
    const result = await PushService.sendTestNotification(OTHER);

    expect(result.success).toBe(false);
    expect(state.invoke).not.toHaveBeenCalled();
  });

  it("sendTestNotification sem sessão falha sem chamar a Edge", async () => {
    state.sessionUserId = null;

    const result = await PushService.sendTestNotification(OWNER);

    expect(result.success).toBe(false);
    expect(state.invoke).not.toHaveBeenCalled();
  });

  it("sendEmail de outra conta rejeita sem chamar a Edge", async () => {
    await expect(
      EmailService.sendEmail({
        to: "alguem@example.com",
        userId: OTHER,
        template: { subject: "Oi", html: "<p>Oi</p>" },
      }),
    ).rejects.toThrow();
    expect(state.invoke).not.toHaveBeenCalled();
  });

  it("dono da sessão (UUID maiúsculo) segue o fluxo normal", async () => {
    state.invoke
      .mockResolvedValueOnce({ data: { success: true, successCount: 1 }, error: null })
      .mockResolvedValueOnce({ data: { success: true, emailId: "e-1" }, error: null });

    await expect(
      PushService.sendTestNotification(OWNER.toUpperCase()),
    ).resolves.toEqual({ success: true });
    await expect(
      EmailService.sendEmail({
        to: "dono@example.com",
        userId: OWNER.toUpperCase(),
        template: { subject: "Oi", html: "<p>Oi</p>" },
      }),
    ).resolves.toEqual({ success: true, emailId: "e-1" });
    expect(state.invoke).toHaveBeenCalledTimes(2);
  });
});
