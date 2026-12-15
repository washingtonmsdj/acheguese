// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  CONSENT_PREFERENCES_CHANGED_EVENT,
  ConsentService,
  LOCAL_CONSENT_STORAGE_KEY,
} from "./ConsentService";

describe("ConsentService local consent owner", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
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
});
