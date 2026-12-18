import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAccessToken: vi.fn(),
  requestAccountDeletion: vi.fn(),
  cancelAccountDeletion: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {},
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {
    getAccessToken: mocks.getAccessToken,
  },
}));

vi.mock("./PrivacyRpcService", () => ({
  PrivacyRpcService: {
    getDeletionStatus: vi.fn(),
    recordConsent: vi.fn(),
    requestAccountDeletion: mocks.requestAccountDeletion,
    cancelAccountDeletion: mocks.cancelAccountDeletion,
  },
}));

vi.mock("@/shared/config/publicSupabase", () => ({
  buildSupabaseFunctionUrl: (name: string) =>
    `https://privacy-contract.invalid/functions/v1/${name}`,
}));
vi.mock("@/core/privacy/config/privacyRollout", () => ({
  assertPrivacyAccountDeletionEnabled: vi.fn(),
  assertPrivacyDataExportEnabled: vi.fn(),
  isPrivacyAccountDeletionEnabled: () => true,
  isPrivacyDataExportEnabled: () => true,
}));

import { PrivacySettingsService } from "./PrivacySettingsService";

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("PrivacySettingsService concurrency ownership", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAccessToken.mockReturnValue("token-a");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shares one deletion request for the same session and normalized reason", async () => {
    const pending = deferred<{ daysUntilPurge: number; status: string }>();
    mocks.requestAccountDeletion.mockReturnValue(pending.promise);

    const first = PrivacySettingsService.requestAccountDeletion({
      accessToken: "token-a",
      reason: "  encerrar conta  ",
    });
    const second = PrivacySettingsService.requestAccountDeletion({
      accessToken: "token-a",
      reason: "encerrar conta",
    });

    expect(mocks.requestAccountDeletion).toHaveBeenCalledTimes(1);
    expect(mocks.requestAccountDeletion).toHaveBeenCalledWith({
      reason: "encerrar conta",
      exportRequested: false,
    });

    pending.resolve({ daysUntilPurge: 30, status: "scheduled" });

    await expect(first).resolves.toEqual({ days_until_purge: 30 });
    await expect(second).resolves.toEqual({ days_until_purge: 30 });
  });

  it("fails closed when cancellation competes with an active deletion request", async () => {
    const pending = deferred<{ daysUntilPurge: number; status: string }>();
    mocks.requestAccountDeletion.mockReturnValue(pending.promise);

    const request = PrivacySettingsService.requestAccountDeletion({
      accessToken: "token-a",
      reason: "encerrar conta",
    });

    await expect(
      PrivacySettingsService.cancelAccountDeletion(),
    ).rejects.toThrow("Ja existe uma operacao de exclusao em andamento");
    expect(mocks.cancelAccountDeletion).not.toHaveBeenCalled();

    pending.resolve({ daysUntilPurge: 30, status: "scheduled" });
    await request;
  });

  it("shares one export only for the same current session", async () => {
    const pending = deferred<Response>();
    const payload = JSON.stringify({
      export_metadata: { format_version: "2.0", sections: ["account"] },
      data: { account: {} },
    });
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal("fetch", fetchMock);

    const first = PrivacySettingsService.exportUserData("token-a");
    const second = PrivacySettingsService.exportUserData("token-a");

    expect(fetchMock).toHaveBeenCalledTimes(1);

    pending.resolve({
      ok: true,
      headers: { get: () => "application/json" },
      text: vi.fn().mockResolvedValue(payload),
    } as unknown as Response);

    const [firstBlob, secondBlob] = await Promise.all([first, second]);
    expect(firstBlob).toBe(secondBlob);
    expect(firstBlob.type).toBe("application/json");
    expect(firstBlob.size).toBe(new Blob([payload]).size);
  });

  it("rejects stale session tokens before export or deletion reaches the backend", async () => {
    mocks.getAccessToken.mockReturnValue("token-b");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      PrivacySettingsService.exportUserData("token-a"),
    ).rejects.toThrow("Sessao alterada. Tente novamente.");
    await expect(
      PrivacySettingsService.requestAccountDeletion({
        accessToken: "token-a",
        reason: "encerrar conta",
      }),
    ).rejects.toThrow("Sessao alterada. Tente novamente.");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.requestAccountDeletion).not.toHaveBeenCalled();
  });
});

describe("PrivacySettingsService honestidade exportacao/exclusao", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAccessToken.mockReturnValue("token-a");
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["corpo vazio", ""],
    ["nao-JSON", "<html>erro</html>"],
    ["JSON de erro com 200", JSON.stringify({ error: "indisponivel" })],
    ["sem data", JSON.stringify({ export_metadata: {} })],
    ["data nao-objeto", JSON.stringify({ export_metadata: {}, data: [] })],
  ])("exportacao 2xx com %s e falha, nao download de sucesso", async (_label, body) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => "application/json" },
      text: vi.fn().mockResolvedValue(body),
    }));
    await expect(PrivacySettingsService.exportUserData("token-a")).rejects.toThrow("Resposta de exportacao invalida");
  });

  it("exportacao nao-2xx e falha", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, text: vi.fn() }));
    await expect(PrivacySettingsService.exportUserData("token-a")).rejects.toThrow("Falha na exportacao");
  });

  it.each(["cancelled", "completed", "failed", "processing"])(
    "recibo de exclusao com status %s nao vira solicitacao registrada",
    async (status) => {
      mocks.requestAccountDeletion.mockResolvedValue({ daysUntilPurge: 30, status });
      await expect(
        PrivacySettingsService.requestAccountDeletion({ accessToken: "token-a", reason: "" }),
      ).rejects.toThrow("Solicitacao de exclusao nao foi agendada");
    },
  );
});
