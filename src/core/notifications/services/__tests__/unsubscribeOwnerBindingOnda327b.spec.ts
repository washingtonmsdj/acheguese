import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
const getCurrentUser = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) } },
  readSupabaseFunctionHttpErrorBody: vi.fn(async () => null),
  resolveSupabaseFunctionErrorMessage: vi.fn(async () => null),
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: () => getCurrentUser() },
}));

import { PushService } from "../PushService";

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SUB = "33333333-3333-4333-8333-333333333333";
const ENDPOINT = "https://push.example/endpoint-a";

describe("PushService.unsubscribe amarra de dono (onda 327B)", () => {
  beforeEach(() => {
    invoke.mockReset();
    getCurrentUser.mockReset();
    invoke.mockResolvedValue({ data: { success: true }, error: null });
  });

  it("outra conta na sessão: não chama a Edge nem confirma remoção", async () => {
    getCurrentUser.mockResolvedValue({ id: OTHER });
    const result = await PushService.unsubscribe(OWNER, SUB, ENDPOINT);
    expect(result.success).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("sem sessão: não chama a Edge nem confirma remoção", async () => {
    getCurrentUser.mockResolvedValue(null);
    const result = await PushService.unsubscribe(OWNER, SUB, ENDPOINT);
    expect(result.success).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("dono legítimo (UUID sem caixa): remove via Edge", async () => {
    getCurrentUser.mockResolvedValue({ id: OWNER.toUpperCase() });
    const result = await PushService.unsubscribe(OWNER, SUB, ENDPOINT);
    expect(result).toEqual({ success: true });
    expect(invoke).toHaveBeenCalledWith("unsubscribe-push", {
      body: { subscriptionId: SUB },
    });
  });
});
