import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  getAccessToken: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getAccessToken: mocks.getAccessToken },
}));

vi.mock("./PrivacyRpcService", () => ({
  PrivacyRpcService: {
    getDeletionStatus: vi.fn(),
    recordConsent: vi.fn(),
    requestAccountDeletion: vi.fn(),
    cancelAccountDeletion: vi.fn(),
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

const validPayload = {
  export_metadata: {
    format_version: "2.0",
    sections: ["account", "profiles"],
  },
  data: {
    account: { email: "titular@example.com" },
    profiles: [],
  },
};

function exportResponse(body: string, type = "application/json; charset=utf-8") {
  return {
    ok: true,
    headers: { get: (name: string) => (name === "content-type" ? type : null) },
    text: vi.fn().mockResolvedValue(body),
  } as unknown as Response;
}

function consentQuery(result: { data: unknown; error: unknown }) {
  const order = vi.fn().mockResolvedValue(result);
  const eq = vi.fn(() => ({
    is: vi.fn(() => ({ order })),
    order,
  }));
  mocks.from.mockReturnValue({ select: vi.fn(() => ({ eq })) });
}

describe("PrivacySettingsService LGPD ack honesty (onda282)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAccessToken.mockReturnValue("token-a");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("exports only with the canonical payload ack", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(exportResponse(JSON.stringify(validPayload))),
    );

    const blob = await PrivacySettingsService.exportUserData("token-a");
    expect(blob.type).toBe("application/json");
    expect(blob.size).toBe(new Blob([JSON.stringify(validPayload)]).size);
  });

  it("rejects an empty 200 body instead of downloading false success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(exportResponse("")));

    await expect(PrivacySettingsService.exportUserData("token-a")).rejects.toThrow(
      "Resposta de exportacao invalida",
    );
  });

  it("rejects a 200 error JSON without the export contract", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(exportResponse(JSON.stringify({ error: "Export failed" }))),
    );

    await expect(PrivacySettingsService.exportUserData("token-a")).rejects.toThrow(
      "Resposta de exportacao invalida",
    );
  });

  it("rejects non-JSON and sections missing from data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(exportResponse("<html>ok</html>", "text/html")),
    );
    await expect(PrivacySettingsService.exportUserData("token-a")).rejects.toThrow(
      "Resposta de exportacao invalida",
    );

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        exportResponse(
          JSON.stringify({
            export_metadata: { format_version: "2.0", sections: ["account", "billing"] },
            data: { account: {} },
          }),
        ),
      ),
    );
    await expect(PrivacySettingsService.exportUserData("token-a")).rejects.toThrow(
      "Resposta de exportacao invalida",
    );
  });

  it("treats null consents without error as unconfirmed, not empty", async () => {
    consentQuery({ data: null, error: null });

    await expect(PrivacySettingsService.getUserConsents("user-1")).rejects.toThrow(
      "Nao foi possivel confirmar seus consentimentos",
    );
    await expect(PrivacySettingsService.getConsentHistory("user-1")).rejects.toThrow(
      "Nao foi possivel confirmar o historico de consentimentos",
    );
  });

  it("keeps a real empty consent list empty", async () => {
    consentQuery({ data: [], error: null });

    await expect(PrivacySettingsService.getUserConsents("user-1")).resolves.toEqual([]);
    await expect(PrivacySettingsService.getConsentHistory("user-1")).resolves.toEqual([]);
  });
});
