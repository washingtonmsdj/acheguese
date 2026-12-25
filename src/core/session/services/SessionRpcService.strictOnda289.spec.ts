import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { functions: { invoke: mocks.invoke } },
  resolveSupabaseFunctionErrorMessage: vi.fn(async () => null),
}));

import { SessionRpcService } from "./SessionRpcService";

/**
 * Onda 289A — fronteira de sessão/MFA sem erro≠vazio.
 * Antes, o broker nullable engolia qualquer falha e o cliente traduzia:
 * getActiveProfile→null (fallback+persistência de perfil errado na
 * hidratação), checkMfaRequired→null, switch→false genérico e
 * revokeAllSessions→null. Payload 2xx malformado também passava
 * (ex.: required:0 = MFA dispensado). Agora erro/malformação rejeita;
 * só `profile:null` e `ok:false` explícitos são vazio/recusa legítimos.
 */
describe("SessionRpcService strict broker (onda 289A)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("propagates broker failure instead of returning empty/false", async () => {
    mocks.invoke.mockResolvedValue({
      data: null,
      error: new Error("edge unavailable"),
    });
    await expect(SessionRpcService.getActiveProfile()).rejects.toThrow(
      "Edge Function invocation failed",
    );
    await expect(SessionRpcService.checkMfaRequired()).rejects.toThrow(
      "Edge Function invocation failed",
    );
    await expect(SessionRpcService.switchActiveProfile("p-1")).rejects.toThrow(
      "Edge Function invocation failed",
    );
    await expect(SessionRpcService.revokeAllSessions()).rejects.toThrow(
      "Edge Function invocation failed",
    );
  });

  it("rejects a 2xx without data acknowledgement", async () => {
    mocks.invoke.mockResolvedValue({ data: {}, error: null });
    await expect(SessionRpcService.checkMfaRequired()).rejects.toThrow(
      /returned no data/,
    );
  });

  it("keeps explicit empty/refusal answers legitimate", async () => {
    mocks.invoke
      .mockResolvedValueOnce({ data: { data: { profile: null } }, error: null })
      .mockResolvedValueOnce({ data: { data: { ok: false } }, error: null })
      .mockResolvedValueOnce({ data: { data: { required: false } }, error: null });
    await expect(SessionRpcService.getActiveProfile()).resolves.toBeNull();
    await expect(SessionRpcService.switchActiveProfile("p-1")).resolves.toBe(false);
    await expect(SessionRpcService.checkMfaRequired()).resolves.toBe(false);
  });

  it("rejects malformed payloads instead of fabricating authority", async () => {
    mocks.invoke
      .mockResolvedValueOnce({ data: { data: {} }, error: null })
      .mockResolvedValueOnce({
        data: { data: { profile: { id: "p-1" } } },
        error: null,
      })
      .mockResolvedValueOnce({ data: { data: { required: 0 } }, error: null })
      .mockResolvedValueOnce({ data: { data: {} }, error: null });
    await expect(SessionRpcService.getActiveProfile()).rejects.toThrow(
      /invalid getActiveProfile payload/,
    );
    await expect(SessionRpcService.getActiveProfile()).rejects.toThrow(
      /invalid getActiveProfile payload/,
    );
    // required:0 não pode dispensar MFA.
    await expect(SessionRpcService.checkMfaRequired()).rejects.toThrow(
      /invalid checkMfaRequired payload/,
    );
    await expect(SessionRpcService.switchActiveProfile("p-1")).rejects.toThrow(
      /invalid switchActiveProfile payload/,
    );
  });

  it("accepts a well-formed active profile and MFA requirement", async () => {
    const profile = { id: "p-1", user_id: "u-1", profile_type: "business" };
    mocks.invoke
      .mockResolvedValueOnce({ data: { data: { profile } }, error: null })
      .mockResolvedValueOnce({ data: { data: { required: true } }, error: null });
    await expect(SessionRpcService.getActiveProfile()).resolves.toEqual(profile);
    await expect(SessionRpcService.checkMfaRequired()).resolves.toBe(true);
    expect(mocks.invoke).toHaveBeenCalledWith("session-rpc", {
      body: { action: "getActiveProfile", params: {} },
    });
  });

  it("revocation requires revoked=true with the requested scope", async () => {
    mocks.invoke
      .mockResolvedValueOnce({
        data: {
          data: { revoked: false, scope: "others", requiresLocalSignOut: false },
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          data: { revoked: true, scope: "global", requiresLocalSignOut: true },
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          data: { revoked: true, scope: "global", requiresLocalSignOut: true },
        },
        error: null,
      });
    // revoked:false nunca é sucesso de logout global.
    await expect(SessionRpcService.revokeAllSessions()).rejects.toThrow(
      /invalid revokeAllSessions payload/,
    );
    // Escopo divergente do pedido também não prova a revogação pedida.
    await expect(SessionRpcService.revokeAllSessions(true)).rejects.toThrow(
      /invalid revokeAllSessions payload/,
    );
    await expect(SessionRpcService.revokeAllSessions(false)).resolves.toEqual({
      revoked: true,
      scope: "global",
      requiresLocalSignOut: true,
    });
  });
});
