// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  recordConsent: vi.fn(),
  serverConsents: vi.fn(),
}));

vi.mock("./PrivacyRpcService", () => ({
  PrivacyRpcService: { recordConsent: mocks.recordConsent },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ is: () => mocks.serverConsents() }),
      }),
    }),
  },
}));

import {
  CONSENT_PREFERENCES_CHANGED_EVENT,
  ConsentService,
  ConsentSyncError,
  LOCAL_CONSENT_STORAGE_KEY,
  PENDING_CONSENT_SYNC_STORAGE_KEY,
} from "./ConsentService";

const recordConsentMock = mocks.recordConsent;

const USER = "user-1";
const fullChoice = (analytics: boolean) => [
  { consent_type: "cookies", granted: true },
  { consent_type: "analytics", granted: analytics },
  { consent_type: "marketing", granted: false },
  { consent_type: "geolocation", granted: false },
  { consent_type: "privacy_policy", granted: true },
];

describe("ConsentService local consent owner", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.recordConsent.mockReset().mockResolvedValue("consent-id");
    mocks.serverConsents.mockReset().mockResolvedValue({ data: [], error: null });
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("fails closed to a new choice when persisted JSON is malformed", async () => {
    window.localStorage.setItem(LOCAL_CONSENT_STORAGE_KEY, "{invalid-json");

    expect(ConsentService.getLocalConsentRecords()).toBeNull();
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
    await expect(ConsentService.getExistingConsents()).resolves.toBeNull();
  });

  it("fails closed without crashing when browser storage cannot be read", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage blocked", "SecurityError");
    });

    expect(ConsentService.getLocalConsentRecords()).toBeNull();
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
    await expect(ConsentService.getExistingConsents()).resolves.toBeNull();
  });

  it("rejects a new choice when browser storage cannot persist it", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage blocked", "QuotaExceededError");
    });

    await expect(
      ConsentService.saveConsentPreferences({
        preferences: {
          analytics: true,
          marketing: false,
          geolocation: false,
        },
        userAgent: "vitest",
      }),
    ).rejects.toThrow("Consent storage unavailable");

    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
  });

  it("persists anonymous preferences and exposes analytics opt-in reactively", async () => {
    const listener = vi.fn();
    const removeListener = ConsentService.subscribeToLocalConsent(listener);

    await ConsentService.saveConsentPreferences({
      preferences: {
        analytics: true,
        marketing: false,
        geolocation: false,
      },
      userAgent: "vitest",
    });

    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(true);
    expect(ConsentService.hasGrantedLocalConsent("marketing")).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);

    const persisted = ConsentService.getLocalConsentRecords();
    expect(persisted).toContainEqual({
      consent_type: "analytics",
      granted: true,
    });

    removeListener();
  });

  it("notifies subscribers when another tab changes the consent key", () => {
    const listener = vi.fn();
    const removeListener = ConsentService.subscribeToLocalConsent(listener);

    window.dispatchEvent(
      new StorageEvent("storage", {
        key: LOCAL_CONSENT_STORAGE_KEY,
        newValue: JSON.stringify([
          { consent_type: "analytics", granted: false },
        ]),
      }),
    );

    expect(listener).toHaveBeenCalledTimes(1);

    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "unrelated-key",
        newValue: "1",
      }),
    );
    expect(listener).toHaveBeenCalledTimes(1);

    removeListener();
    window.dispatchEvent(new Event(CONSENT_PREFERENCES_CHANGED_EVENT));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("revogar limpa ids first-party antes de notificar; reconceder nao restaura", async () => {
    window.localStorage.setItem("analytics_session_id", "session_old");
    window.sessionStorage.setItem("education_session_id", "edu_old");
    let idsAtNotify: unknown = "not-notified";
    const remove = ConsentService.subscribeToLocalConsent(() => {
      idsAtNotify = [
        window.localStorage.getItem("analytics_session_id"),
        window.sessionStorage.getItem("education_session_id"),
      ];
    });
    await ConsentService.saveConsentPreferences({
      preferences: { analytics: false, marketing: true, geolocation: false },
      userAgent: "vitest",
    });
    expect(idsAtNotify).toEqual([null, null]);
    expect(window.localStorage.getItem("analytics_session_id")).toBeNull();
    expect(window.sessionStorage.getItem("education_session_id")).toBeNull();
    remove();
  });

  it("salvar analytics true ou so marketing nao limpa ids", async () => {
    window.localStorage.setItem("analytics_session_id", "session_keep");
    window.sessionStorage.setItem("education_session_id", "edu_keep");
    await ConsentService.saveConsentPreferences({
      preferences: { analytics: true, marketing: false, geolocation: false },
      userAgent: "vitest",
    });
    expect(window.localStorage.getItem("analytics_session_id")).toBe("session_keep");
    expect(window.sessionStorage.getItem("education_session_id")).toBe("edu_keep");
  });

  it("storage event de revogacao em outra aba limpa education id desta aba", () => {
    window.sessionStorage.setItem("education_session_id", "edu_tab");
    const remove = ConsentService.subscribeToLocalConsent(() => undefined);
    window.dispatchEvent(new StorageEvent("storage", {
      key: LOCAL_CONSENT_STORAGE_KEY,
      newValue: JSON.stringify([{ consent_type: "analytics", granted: false }]),
    }));
    expect(window.sessionStorage.getItem("education_session_id")).toBeNull();
    remove();
  });

  it("removeItem lancando num storage nao impede o outro nem o salvamento", async () => {
    window.sessionStorage.setItem("education_session_id", "edu_x");
    const orig = Storage.prototype.removeItem;
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (this: Storage, k: string) {
      if (this === window.localStorage) throw new DOMException("blocked", "SecurityError");
      return orig.call(this, k);
    });
    await expect(ConsentService.saveConsentPreferences({
      preferences: { analytics: false, marketing: false, geolocation: false },
      userAgent: "vitest",
    })).resolves.toBeUndefined();
    expect(window.sessionStorage.getItem("education_session_id")).toBeNull();
  });

  it("toggle revogar analytics derruba o gate local e notifica antes do RPC", async () => {
    window.localStorage.setItem(
      LOCAL_CONSENT_STORAGE_KEY,
      JSON.stringify([
        { consent_type: "analytics", granted: true },
        { consent_type: "marketing", granted: true },
      ]),
    );
    window.localStorage.setItem("analytics_session_id", "session_old");
    const listener = vi.fn();
    const remove = ConsentService.subscribeToLocalConsent(listener);
    let resolveRpc: (value: string) => void = () => undefined;
    recordConsentMock.mockImplementation(
      () => new Promise<string>((resolve) => { resolveRpc = resolve; }),
    );

    const pending = ConsentService.updateConsentPreference({
      userId: "user-1",
      consentType: "analytics",
      granted: false,
      userAgent: "vitest",
    });

    // RPC ainda pendente: Analytics/Sentry ja observam revogado, ids limpos,
    // e os demais consentimentos locais foram preservados.
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
    expect(ConsentService.hasGrantedLocalConsent("marketing")).toBe(true);
    expect(window.localStorage.getItem("analytics_session_id")).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);

    await vi.waitFor(() => expect(recordConsentMock).toHaveBeenCalled());
    resolveRpc("consent-id");
    await pending;
    expect(recordConsentMock).toHaveBeenCalledWith(
      expect.objectContaining({ consentType: "analytics", granted: false }),
    );
    remove();
  });

  it("toggle revogar mantem gate local fechado se o RPC falhar", async () => {
    window.localStorage.setItem(
      LOCAL_CONSENT_STORAGE_KEY,
      JSON.stringify([{ consent_type: "analytics", granted: true }]),
    );
    recordConsentMock.mockRejectedValue(new Error("broker down"));

    await expect(
      ConsentService.updateConsentPreference({
        userId: "user-1",
        consentType: "analytics",
        granted: false,
        userAgent: "vitest",
      }),
    ).rejects.toThrow("Consent applied locally but not confirmed by the account");

    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
  });

  it("toggle conceder so abre o gate local depois do RPC confirmar", async () => {
    window.localStorage.setItem(
      LOCAL_CONSENT_STORAGE_KEY,
      JSON.stringify([{ consent_type: "analytics", granted: false }]),
    );
    let resolveRpc: (value: string) => void = () => undefined;
    recordConsentMock.mockImplementation(
      () => new Promise<string>((resolve) => { resolveRpc = resolve; }),
    );

    const pending = ConsentService.updateConsentPreference({
      userId: "user-1",
      consentType: "analytics",
      granted: true,
      userAgent: "vitest",
    });
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);

    await vi.waitFor(() => expect(recordConsentMock).toHaveBeenCalled());
    resolveRpc("consent-id");
    await pending;
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(true);
  });

  it("toggle conceder nao abre o gate local se o RPC falhar", async () => {
    recordConsentMock.mockRejectedValue(new Error("broker down"));

    await expect(
      ConsentService.updateConsentPreference({
        userId: "user-1",
        consentType: "analytics",
        granted: true,
        userAgent: "vitest",
      }),
    ).rejects.toThrow("Consent not confirmed by the account and not applied locally");

    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
    expect(ConsentService.getLocalConsentRecords()).toBeNull();
  });

  it("reconciliar revogacao do ledger derruba gate local; concessao nao abre", () => {
    window.localStorage.setItem(
      LOCAL_CONSENT_STORAGE_KEY,
      JSON.stringify([
        { consent_type: "analytics", granted: true },
        { consent_type: "marketing", granted: false },
      ]),
    );
    const listener = vi.fn();
    const remove = ConsentService.subscribeToLocalConsent(listener);

    expect(
      ConsentService.reconcileRevocationsFromServer([
        { consent_type: "analytics", granted: false },
        { consent_type: "marketing", granted: true },
      ]),
    ).toBe(true);
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
    expect(ConsentService.hasGrantedLocalConsent("marketing")).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);

    // Sem mudanca nova: nao reescreve nem renotifica.
    expect(
      ConsentService.reconcileRevocationsFromServer([
        { consent_type: "analytics", granted: false },
      ]),
    ).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    remove();
  });
});

describe("ConsentService SSOT local x servidor (onda282)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.recordConsent.mockReset().mockResolvedValue("consent-id");
    mocks.serverConsents.mockReset().mockResolvedValue({ data: [], error: null });
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("revogar no banner para Analytics/Sentry antes do servidor responder e nao diverge em silencio", async () => {
    window.localStorage.setItem(LOCAL_CONSENT_STORAGE_KEY, JSON.stringify(fullChoice(true)));
    window.localStorage.setItem("analytics_session_id", "session_old");
    let rejectRpc!: (reason: unknown) => void;
    mocks.recordConsent.mockImplementation(
      () => new Promise((_resolve, reject) => { rejectRpc = reject; }),
    );
    const seenAtNotify: boolean[] = [];
    const remove = ConsentService.subscribeToLocalConsent(() => {
      seenAtNotify.push(ConsentService.hasGrantedLocalConsent("analytics"));
    });

    const saving = ConsentService.saveConsentPreferences({
      userId: USER,
      preferences: { analytics: false, marketing: false, geolocation: false },
      userAgent: "vitest",
    });
    // Antes de qualquer resposta do servidor, o gate local ja fechou.
    await vi.waitFor(() => expect(mocks.recordConsent).toHaveBeenCalled());
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
    expect(seenAtNotify).toContain(false);
    expect(window.localStorage.getItem("analytics_session_id")).toBeNull();

    rejectRpc(new Error("offline"));
    const error = await saving.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConsentSyncError);
    expect((error as ConsentSyncError).localApplied).toBe(true);
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
    expect(ConsentService.getPendingConsentSync(USER)?.records).toContainEqual({
      consent_type: "analytics",
      granted: false,
    });
    remove();
  });

  it("conceder so ativa local apos o servidor confirmar; falha nao ativa e deixa pendencia para retry", async () => {
    mocks.recordConsent.mockRejectedValue(new Error("offline"));
    const error = await ConsentService.saveConsentPreferences({
      userId: USER,
      preferences: { analytics: true, marketing: true, geolocation: false },
      userAgent: "vitest",
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConsentSyncError);
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
    expect(ConsentService.hasGrantedLocalConsent("marketing")).toBe(false);
    expect(ConsentService.getPendingConsentSync(USER)).not.toBeNull();

    mocks.recordConsent.mockReset().mockResolvedValue("consent-id");
    await ConsentService.saveConsentPreferences({
      userId: USER,
      preferences: { analytics: true, marketing: true, geolocation: false },
      userAgent: "vitest",
    });
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(true);
    expect(window.localStorage.getItem(PENDING_CONSENT_SYNC_STORAGE_KEY)).toBeNull();
  });

  it("revogacoes sao enviadas ao servidor antes das concessoes", async () => {
    await ConsentService.saveConsentPreferences({
      userId: USER,
      preferences: { analytics: false, marketing: true, geolocation: false },
      userAgent: "vitest",
    });
    const order = mocks.recordConsent.mock.calls.map(
      (call) => (call[0] as { granted: boolean }).granted,
    );
    expect(order).toEqual([false, false, true, true, true]);
  });

  it("revogar na conta (um tipo) fecha o gate local na hora; falha do servidor vira pendencia honesta", async () => {
    window.localStorage.setItem(LOCAL_CONSENT_STORAGE_KEY, JSON.stringify(fullChoice(true)));
    mocks.recordConsent.mockRejectedValue(new Error("offline"));
    const error = await ConsentService.recordConsentPreference({
      userId: USER,
      consentType: "analytics",
      granted: false,
      userAgent: "vitest",
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConsentSyncError);
    expect((error as ConsentSyncError).localApplied).toBe(true);
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
    // Demais tipos preservados no espelho local.
    expect(ConsentService.getLocalConsentRecords()).toContainEqual({
      consent_type: "privacy_policy",
      granted: true,
    });
    expect(ConsentService.getPendingConsentSync(USER)?.records).toEqual([
      { consent_type: "analytics", granted: false },
    ]);
  });

  it("conceder na conta com falha do servidor nao ativa nada nem deixa pendencia", async () => {
    window.localStorage.setItem(LOCAL_CONSENT_STORAGE_KEY, JSON.stringify(fullChoice(false)));
    mocks.recordConsent.mockRejectedValue(new Error("offline"));
    const error = await ConsentService.recordConsentPreference({
      userId: USER,
      consentType: "analytics",
      granted: true,
      userAgent: "vitest",
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConsentSyncError);
    expect((error as ConsentSyncError).localApplied).toBe(false);
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
    expect(ConsentService.getPendingConsentSync(USER)).toBeNull();
  });

  it("aceite de termos entra no espelho local sem inventar escolha opcional", async () => {
    await ConsentService.recordConsentPreference({
      userId: USER,
      consentType: "terms_of_service",
      granted: true,
      userAgent: "vitest",
    });
    expect(ConsentService.getLocalConsentRecords()).toEqual([
      { consent_type: "terms_of_service", granted: true },
    ]);
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
  });

  it("reconciliacao: revogacao feita em outro aparelho fecha o gate local", async () => {
    window.localStorage.setItem(LOCAL_CONSENT_STORAGE_KEY, JSON.stringify(fullChoice(true)));
    mocks.serverConsents.mockResolvedValue({ data: fullChoice(false), error: null });
    const listener = vi.fn();
    const remove = ConsentService.subscribeToLocalConsent(listener);
    const merged = await ConsentService.getExistingConsents(USER);
    expect(merged).toContainEqual({ consent_type: "analytics", granted: false });
    expect(ConsentService.hasGrantedLocalConsent("analytics")).toBe(false);
    expect(listener).toHaveBeenCalled();
    expect(ConsentService.getPendingConsentSync(USER)).toBeNull();
    remove();
  });

  it("reconciliacao: escolha local ausente no servidor vira pendencia, nao divergencia silenciosa", async () => {
    window.localStorage.setItem(LOCAL_CONSENT_STORAGE_KEY, JSON.stringify(fullChoice(false)));
    mocks.serverConsents.mockResolvedValue({ data: [], error: null });
    const merged = await ConsentService.getExistingConsents(USER);
    expect(merged).toContainEqual({ consent_type: "analytics", granted: false });
    expect(ConsentService.getPendingConsentSync(USER)?.records).toContainEqual({
      consent_type: "analytics",
      granted: false,
    });
  });

  it("com pendencia aberta, leitura nao reconcilia por cima da intencao do usuario", async () => {
    window.localStorage.setItem(LOCAL_CONSENT_STORAGE_KEY, JSON.stringify(fullChoice(false)));
    window.localStorage.setItem(
      PENDING_CONSENT_SYNC_STORAGE_KEY,
      JSON.stringify({ userId: USER, records: fullChoice(true) }),
    );
    const merged = await ConsentService.getExistingConsents(USER);
    expect(mocks.serverConsents).not.toHaveBeenCalled();
    expect(merged).toContainEqual({ consent_type: "analytics", granted: false });
    // Pendencia de outro usuario nao e exposta como do atual.
    expect(ConsentService.getPendingConsentSync("outro")).toBeNull();
  });
});
