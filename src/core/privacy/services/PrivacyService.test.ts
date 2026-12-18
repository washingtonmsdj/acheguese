import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, resolveErrorMessage } = vi.hoisted(() => ({
  invoke: vi.fn(),
  resolveErrorMessage: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { functions: { invoke }, from: vi.fn() },
  resolveSupabaseFunctionErrorMessage: resolveErrorMessage,
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: {
    error: vi.fn(),
    info: vi.fn(),
  },
}));

import { PrivacyService } from "./PrivacyService";

const params = {
  requesterName: "Pessoa Titular",
  requesterEmail: "titular@example.com",
  subject: "Acesso aos dados",
  requestType: "access" as const,
  message: "Solicito acesso aos meus dados.",
  honeypot: "",
  turnstileToken: "token",
};

describe("PrivacyService.createDPORequest ack", () => {
  beforeEach(() => {
    invoke.mockReset();
    resolveErrorMessage.mockReset();
    resolveErrorMessage.mockResolvedValue(null);
  });

  it("succeeds only with the registered ack", async () => {
    invoke.mockResolvedValue({ data: { status: "registered" }, error: null });

    await expect(PrivacyService.createDPORequest(params)).resolves.toBeUndefined();
    expect(invoke).toHaveBeenCalledWith("submit-dpo-request", {
      body: expect.objectContaining({ requestType: "access" }),
    });
  });

  it("does not turn a non-registered status into success", async () => {
    invoke.mockResolvedValue({ data: { status: "queued" }, error: null });

    await expect(PrivacyService.createDPORequest(params)).rejects.toThrow(
      "Não foi possível registrar sua solicitação de privacidade.",
    );
  });

  it("fails closed on turnstile failure and invalid payloads", async () => {
    invoke.mockResolvedValueOnce({ data: { status: "turnstile_failed" }, error: null });
    await expect(PrivacyService.createDPORequest(params)).rejects.toThrow(
      "proteção anti-spam",
    );

    invoke.mockResolvedValueOnce({ data: null, error: null });
    await expect(PrivacyService.createDPORequest(params)).rejects.toThrow(
      "Resposta inválida do canal de privacidade.",
    );
  });

  it("preserves the safe structured Edge error", async () => {
    const httpError = { message: "Edge Function returned a non-2xx status code" };
    invoke.mockResolvedValue({ data: null, error: httpError });
    resolveErrorMessage.mockResolvedValue("Invalid or expired token");

    await expect(PrivacyService.createDPORequest(params)).rejects.toThrow(
      "Invalid or expired token",
    );
    expect(resolveErrorMessage).toHaveBeenCalledWith(httpError);
  });
});
