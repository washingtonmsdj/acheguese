// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  ANALYTICS_CONSENT_SUPPRESSED_ERROR,
  FIRST_PARTY_ANALYTICS_CONSENT_GATE_ENABLED,
  resolveFirstPartyAnalyticsEmission,
  shouldEmitFirstPartyAnalytics,
} from "./firstPartyAnalyticsConsent";
import {
  ConsentService,
  LOCAL_CONSENT_STORAGE_KEY,
} from "./services/ConsentService";

describe("first-party analytics consent gate (desligado por desenho)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("nasce desligado: ligar é decisão do dono/LGPD, não desta lane", () => {
    expect(FIRST_PARTY_ANALYTICS_CONSENT_GATE_ENABLED).toBe(false);
    expect(ANALYTICS_CONSENT_SUPPRESSED_ERROR).toBe(
      "analytics_consent_not_granted",
    );
  });

  it("desligado emite evento identificado sem consentimento e sem ler storage", () => {
    const read = vi.spyOn(ConsentService, "hasGrantedLocalConsent");

    expect(shouldEmitFirstPartyAnalytics("identified_event")).toBe(true);
    expect(shouldEmitFirstPartyAnalytics()).toBe(true);
    // Comportamento vigente intacto: nem a leitura do consentimento entra.
    expect(read).not.toHaveBeenCalled();
  });

  it("ligado suprime identificado sem opt-in e emite com opt-in", () => {
    expect(shouldEmitFirstPartyAnalytics("identified_event", true)).toBe(
      false,
    );

    window.localStorage.setItem(
      LOCAL_CONSENT_STORAGE_KEY,
      JSON.stringify([{ consent_type: "analytics", granted: false }]),
    );
    expect(shouldEmitFirstPartyAnalytics("identified_event", true)).toBe(
      false,
    );

    window.localStorage.setItem(
      LOCAL_CONSENT_STORAGE_KEY,
      JSON.stringify([{ consent_type: "analytics", granted: true }]),
    );
    expect(shouldEmitFirstPartyAnalytics("identified_event", true)).toBe(
      true,
    );
  });

  it("ligado falha fechado com storage inválido ou bloqueado", () => {
    window.localStorage.setItem(LOCAL_CONSENT_STORAGE_KEY, "{invalid-json");
    expect(shouldEmitFirstPartyAnalytics("identified_event", true)).toBe(
      false,
    );

    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage blocked", "SecurityError");
    });
    expect(shouldEmitFirstPartyAnalytics("identified_event", true)).toBe(
      false,
    );
  });

  it("contador agregado não é suprimido por este gate", () => {
    expect(shouldEmitFirstPartyAnalytics("aggregate_counter", true)).toBe(
      true,
    );
    expect(
      resolveFirstPartyAnalyticsEmission({
        category: "aggregate_counter",
        gateEnabled: true,
        analyticsConsentGranted: false,
      }),
    ).toBe("emit");
  });

  it("matriz pura do resolvedor", () => {
    expect(
      resolveFirstPartyAnalyticsEmission({
        category: "identified_event",
        gateEnabled: false,
        analyticsConsentGranted: false,
      }),
    ).toBe("emit");
    expect(
      resolveFirstPartyAnalyticsEmission({
        category: "identified_event",
        gateEnabled: true,
        analyticsConsentGranted: false,
      }),
    ).toBe("suppress");
    expect(
      resolveFirstPartyAnalyticsEmission({
        category: "identified_event",
        gateEnabled: true,
        analyticsConsentGranted: true,
      }),
    ).toBe("emit");
  });
});
