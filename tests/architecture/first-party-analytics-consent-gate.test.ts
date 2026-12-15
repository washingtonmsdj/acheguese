import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

const GATE = "src/core/privacy/firstPartyAnalyticsConsent.ts";
const DESIGN =
  "docs/09-reference/governance/privacy/FIRST_PARTY_ANALYTICS_CONSENT_DESIGN.md";

describe("first-party analytics consent gate", () => {
  it("ships disabled: turning it on is an owner/LGPD decision", () => {
    const gate = read(GATE);

    expect(gate).toContain(
      "FIRST_PARTY_ANALYTICS_CONSENT_GATE_ENABLED = false",
    );
    expect(gate).not.toContain(
      "FIRST_PARTY_ANALYTICS_CONSENT_GATE_ENABLED = true",
    );
    // Desligado nem lê consentimento: comportamento vigente intacto.
    expect(gate).toContain(
      'if (category === "aggregate_counter" || !gateEnabled) return true;',
    );
    expect(gate).toContain('hasGrantedLocalConsent("analytics")');
  });

  it("wires every identified first-party emitter through the gate", () => {
    const analytics = read("src/core/analytics/AnalyticsService.ts");
    expect(analytics).toContain(
      'shouldEmitFirstPartyAnalytics("identified_event")',
    );
    expect(analytics).toContain("ANALYTICS_CONSENT_SUPPRESSED_ERROR");
    // Supressão antes da RPC e antes de mintar session_id.
    expect(analytics.indexOf("ANALYTICS_CONSENT_SUPPRESSED_ERROR")).toBeLessThan(
      analytics.indexOf('"track_analytics_event"'),
    );

    const education = read(
      "src/core/education/services/EducationTrackingService.ts",
    );
    expect(education).toContain(
      "shouldEmitFirstPartyAnalytics('identified_event')",
    );
    expect(
      education.indexOf("shouldEmitFirstPartyAnalytics"),
    ).toBeLessThan(education.indexOf("education_analytics_events"));

    // Work-opportunity delega para AnalyticsService: herda o gate sem
    // uma segunda decisão espalhada.
    const workOpportunity = read(
      "src/core/work-opportunities/services/WorkOpportunityTelemetryService.ts",
    );
    expect(workOpportunity).toContain("AnalyticsService.trackEvent");
    expect(workOpportunity).not.toContain("shouldEmitFirstPartyAnalytics");
  });

  it("keeps the aggregate public counter as an explicit separate category", () => {
    const counter = read(
      "src/core/analytics/services/PublicViewTrackingService.ts",
    );

    expect(counter).toContain(
      'shouldEmitFirstPartyAnalytics("aggregate_counter")',
    );
    // Sem payload de usuário/sessão: só entidade.
    expect(counter).not.toContain("session_id");
    expect(counter).not.toContain("user_id");
  });

  it("never gates metric reads", () => {
    const analytics = read("src/core/analytics/AnalyticsService.ts");
    const readsStart = analytics.indexOf("async getMetrics");
    // getSessionId fica depois das leituras e é emissão, não leitura.
    const readsEnd = analytics.indexOf("getSessionId(): string {");

    expect(readsStart).toBeGreaterThan(-1);
    expect(readsEnd).toBeGreaterThan(readsStart);
    expect(analytics.slice(readsStart, readsEnd)).not.toContain(
      "shouldEmitFirstPartyAnalytics",
    );
  });

  it("records the decision, options and turn-on checklist in the design doc", () => {
    const design = read(DESIGN);

    expect(design).toContain("FIRST_PARTY_ANALYTICS_CONSENT_GATE_ENABLED");
    expect(design).toContain("legítimo interesse");
    expect(design).toContain("#68");
    expect(design).toContain("aggregate_counter");
    expect(design).toContain("analytics_consent_not_granted");
  });
});
