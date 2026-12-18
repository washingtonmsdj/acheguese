import { describe, expect, it } from "vitest";

import {
  assessSosLocation,
  buildSosLocationMetadata,
  buildSosOutcomeMessage,
  classifySosDeliveryOutcome,
  sosLocationLabelFromAlert,
  SOS_FRESH_LOCATION_MAX_AGE_MS,
} from "./sosPolicy";
import type { EmergencyContactDeliverySummary } from "../types";

const NOW = Date.parse("2026-12-17T23:40:00.000Z");
const base = { latitude: -12.97, longitude: -38.5, accuracy: 12 };

function summary(
  partial: Partial<EmergencyContactDeliverySummary>,
): EmergencyContactDeliverySummary {
  return {
    contactsAttempted: 0,
    contactsNotified: 0,
    contactIds: [],
    successful: 0,
    inProgress: 0,
    reconciliationRequired: 0,
    cancelled: 0,
    failed: 0,
    outcome: "no_contacts",
    ...partial,
  };
}

describe("assessSosLocation — só GPS fresco é posição atual", () => {
  it("GPS fresco vira posição atual com fonte, idade e precisão", () => {
    const result = assessSosLocation(
      { ...base, source: "gps", capturedAtMs: NOW - 10_000 },
      NOW,
    );
    expect(result.kind).toBe("current");
    if (result.kind !== "current") return;
    expect(result.location.source).toBe("gps");
    expect(result.location.ageMs).toBe(10_000);
    expect(result.location.capturedAt).toBe(
      new Date(NOW - 10_000).toISOString(),
    );
    expect(result.label).toContain("GPS atual");
    expect(result.label).toContain("±12 m");
    expect(buildSosLocationMetadata(result)).toEqual({
      locationProvenance: {
        source: "gps",
        capturedAt: new Date(NOW - 10_000).toISOString(),
        ageMs: 10_000,
        accuracy: 12,
        isCurrent: true,
      },
    });
  });

  it("GPS além do limite de frescor é última conhecida rotulada", () => {
    const result = assessSosLocation(
      {
        ...base,
        source: "gps",
        capturedAtMs: NOW - SOS_FRESH_LOCATION_MAX_AGE_MS - 1,
      },
      NOW,
    );
    expect(result.kind).toBe("last_known");
    expect(result.label).toContain("Sem posição atual");
    expect(result.label).toContain("não como atual");
    const metadata = buildSosLocationMetadata(result);
    expect(metadata.locationProvenance.isCurrent).toBe(false);
    expect(metadata.lastKnownLocation?.source).toBe("gps");
  });

  it("cache de 15 min nunca finge posição atual, mesmo recém-lido", () => {
    const result = assessSosLocation(
      { ...base, source: "cache", capturedAtMs: NOW - 15 * 60_000 },
      NOW,
    );
    expect(result.kind).toBe("last_known");
    expect(result.label).toContain("há 15 min");
    expect(result.label).toContain("cache do aparelho");
  });

  it("IP com timestamp de agora continua aproximado, não atual", () => {
    const result = assessSosLocation(
      { ...base, accuracy: 5_000, source: "ip", capturedAtMs: NOW },
      NOW,
    );
    expect(result.kind).toBe("last_known");
    expect(result.label).toContain("aproximação por IP");
    expect(buildSosLocationMetadata(result).locationProvenance).toMatchObject(
      { source: "ip", isCurrent: false },
    );
  });

  it("sem fonte ou sem idade conhecida não vira posição atual", () => {
    expect(
      assessSosLocation({ ...base, source: "unknown" }, NOW).kind,
    ).toBe("last_known");
    expect(assessSosLocation({ ...base, source: "gps" }, NOW).kind).toBe(
      "last_known",
    );
  });

  it("coordenada inválida, ausência e relógio muito adiantado: sem posição", () => {
    expect(assessSosLocation(null, NOW).kind).toBe("unavailable");
    expect(
      assessSosLocation(
        { latitude: 999, longitude: 0, source: "gps", capturedAtMs: NOW },
        NOW,
      ).kind,
    ).toBe("unavailable");
    expect(
      assessSosLocation(
        { ...base, source: "gps", capturedAtMs: NOW + 10 * 60_000 },
        NOW,
      ).kind,
    ).toBe("unavailable");
    expect(buildSosLocationMetadata(assessSosLocation(null, NOW))).toEqual({
      locationProvenance: { source: "unavailable", isCurrent: false },
    });
  });
});

describe("classifySosDeliveryOutcome — erro ≠ vazio ≠ sucesso", () => {
  it("zero contatos é no_contacts; erro é unknown_error", () => {
    expect(classifySosDeliveryOutcome(summary({}))).toBe("no_contacts");
    expect(classifySosDeliveryOutcome(summary({}), "db down")).toBe(
      "unknown_error",
    );
  });

  it("notificado sem falhas, parcial, em andamento e nenhum", () => {
    expect(
      classifySosDeliveryOutcome(
        summary({ contactsAttempted: 2, contactsNotified: 2, successful: 2 }),
      ),
    ).toBe("notified");
    expect(
      classifySosDeliveryOutcome(
        summary({
          contactsAttempted: 2,
          contactsNotified: 1,
          successful: 1,
          failed: 1,
        }),
      ),
    ).toBe("partial");
    expect(
      classifySosDeliveryOutcome(
        summary({ contactsAttempted: 1, inProgress: 1 }),
      ),
    ).toBe("in_progress");
    expect(
      classifySosDeliveryOutcome(
        summary({ contactsAttempted: 2, failed: 1, cancelled: 1 }),
      ),
    ).toBe("none_notified");
  });
});

describe("buildSosOutcomeMessage — resultado honesto", () => {
  const locationLabel = "Posição GPS atual (agora, precisão ±12 m)";

  it("sucesso só com contato notificado sem falhas", () => {
    const message = buildSosOutcomeMessage({
      delivery: summary({
        contactsAttempted: 1,
        contactsNotified: 1,
        successful: 1,
        outcome: "notified",
      }),
      locationLabel,
    });
    expect(message.tone).toBe("success");
    expect(message.description).toContain(locationLabel);
  });

  it("zero contatos é aviso explícito, não sucesso", () => {
    const message = buildSosOutcomeMessage({
      delivery: summary({ outcome: "no_contacts" }),
      locationLabel,
    });
    expect(message.tone).toBe("warning");
    expect(message.title).toContain("nenhum contato notificado");
    expect(message.description).toContain("ninguém foi avisado");
  });

  it("falha de todos, parcial, em andamento e erro são avisos distintos", () => {
    const cases = [
      summary({
        contactsAttempted: 2,
        failed: 2,
        outcome: "none_notified",
      }),
      summary({
        contactsAttempted: 2,
        contactsNotified: 1,
        successful: 1,
        failed: 1,
        outcome: "partial",
      }),
      summary({ contactsAttempted: 1, inProgress: 1, outcome: "in_progress" }),
      summary({ outcome: "unknown_error", error: "db down" }),
    ];
    const titles = cases.map(
      (delivery) =>
        buildSosOutcomeMessage({ delivery, locationLabel }).title,
    );
    for (const delivery of cases) {
      expect(buildSosOutcomeMessage({ delivery, locationLabel }).tone).toBe(
        "warning",
      );
    }
    expect(new Set(titles).size).toBe(cases.length);
    // Sem resumo algum também não é sucesso.
    expect(buildSosOutcomeMessage({ locationLabel }).tone).toBe("warning");
  });
});

describe("sosLocationLabelFromAlert", () => {
  it("coluna GPS fresca rotula atual; lastKnown rotula antiga; nada rotula ausência", () => {
    expect(
      sosLocationLabelFromAlert(
        {
          location: {
            ...base,
            source: "gps",
            capturedAt: new Date(NOW - 5_000).toISOString(),
          },
        },
        NOW,
      ),
    ).toContain("GPS atual");
    expect(
      sosLocationLabelFromAlert(
        {
          metadata: {
            lastKnownLocation: {
              ...base,
              source: "cache",
              capturedAt: new Date(NOW - 12 * 60_000).toISOString(),
            },
          },
        },
        NOW,
      ),
    ).toContain("há 12 min");
    expect(sosLocationLabelFromAlert({}, NOW)).toBe(
      "Sem localização disponível",
    );
  });
});
