import { describe, expect, it } from "vitest";
import {
  getPublicOpenStatusLabel,
  resolvePublicOpenStatus,
  type PublicOpenStatusInput,
} from "./publicOpenStatus";

const base = { open: true, todayHours: "08:00 - 18:00" } as const;

function input(
  overrides: Partial<PublicOpenStatusInput>,
): PublicOpenStatusInput {
  return {
    base,
    hasOpeningHours: true,
    operationConfig: null,
    businessHoursStatus: null,
    checkState: "ready",
    now: Date.parse("2026-12-17T12:00:00Z"),
    ...overrides,
  };
}

describe("resolvePublicOpenStatus (onda 26)", () => {
  it("pendente não afirma aberto: fechamento temporário ainda desconhecido", () => {
    const status = resolvePublicOpenStatus(input({ checkState: "pending" }));
    expect(status).toEqual({
      open: null,
      todayHours: "08:00 - 18:00",
      unknown: true,
    });
    expect(getPublicOpenStatusLabel(status)).toBe("Status não confirmado");
  });

  it("erro da consulta não vira aberto nem fechado", () => {
    const status = resolvePublicOpenStatus(
      input({
        checkState: "error",
        businessHoursStatus: { isOpen: true, nextOpening: null },
      }),
    );
    expect(status.open).toBeNull();
    expect(status.unknown).toBe(true);
  });

  it("fechamento temporário conhecido vence mesmo com a outra consulta em erro", () => {
    const status = resolvePublicOpenStatus(
      input({
        checkState: "error",
        operationConfig: {
          is_temporarily_closed: true,
          temporarily_closed_until: "2026-12-20T00:00:00Z",
          temporarily_closed_reason: "Reforma",
        },
      }),
    );
    expect(status).toEqual({ open: false, todayHours: "Reforma" });
  });

  it("fechado pelo expediente é fato mesmo sem confirmar fechamento temporário", () => {
    const status = resolvePublicOpenStatus(
      input({
        checkState: "error",
        businessHoursStatus: {
          isOpen: false,
          nextOpening: { opens_at: "08:00:00" },
        },
      }),
    );
    expect(status.open).toBe(false);
    expect(status.unknown).toBeUndefined();
  });

  it("confirmado aberto só depois da checagem pronta", () => {
    const status = resolvePublicOpenStatus(
      input({
        operationConfig: { is_temporarily_closed: false },
        businessHoursStatus: { isOpen: true, nextOpening: null },
      }),
    );
    expect(status).toEqual({ open: true, todayHours: "08:00 - 18:00" });
    expect(getPublicOpenStatusLabel(status)).toBe("Aberto agora");
  });

  it("sem horário informado e checagem pronta preserva o snapshot", () => {
    const status = resolvePublicOpenStatus(
      input({
        base: { open: null, todayHours: null },
        hasOpeningHours: false,
      }),
    );
    expect(status).toEqual({ open: null, todayHours: null });
    expect(getPublicOpenStatusLabel(status)).toBe("Horário não informado");
  });
});
