import { describe, expect, it } from "vitest";
import {
  isTemporaryClosureActive,
  publicOpenStatusLabel,
  resolvePublicOpenStatus,
  type ResolvePublicOpenStatusInput,
} from "../publicOpenStatus";

const NOW = new Date("2026-12-18T15:00:00-03:00").getTime();

const baseInput: ResolvePublicOpenStatusInput = {
  base: { open: true, todayHours: "08:00 – 18:00" },
  operationConfig: null,
  operationKnown: true,
  status: { isOpen: true, nextOpening: null },
  statusKnown: true,
  hasOpeningHours: true,
  now: NOW,
};

describe("resolvePublicOpenStatus (onda 295A)", () => {
  it("config operacional não provada (loading/erro) não afirma aberto", () => {
    expect(
      resolvePublicOpenStatus({ ...baseInput, operationKnown: false }),
    ).toEqual({ open: null, todayHours: "08:00 – 18:00" });
  });

  it("status RPC não provado com horários não afirma aberto", () => {
    expect(
      resolvePublicOpenStatus({ ...baseInput, statusKnown: false, status: null }),
    ).toEqual({ open: null, todayHours: "08:00 – 18:00" });
  });

  it("fechamento temporário provado fecha mesmo com RPC aberto", () => {
    expect(
      resolvePublicOpenStatus({
        ...baseInput,
        operationConfig: {
          is_temporarily_closed: true,
          temporarily_closed_reason: "Reforma",
          temporarily_closed_until: "2026-12-20T00:00:00-03:00",
        },
      }),
    ).toEqual({ open: false, todayHours: "Reforma" });
  });

  it("data final ilegível não expira o fechamento (fail-closed)", () => {
    expect(
      isTemporaryClosureActive(
        { is_temporarily_closed: true, temporarily_closed_until: "lixo" },
        NOW,
      ),
    ).toBe(true);
    expect(
      isTemporaryClosureActive(
        {
          is_temporarily_closed: true,
          temporarily_closed_until: "2026-12-17T00:00:00-03:00",
        },
        NOW,
      ),
    ).toBe(false);
  });

  it("RPC fechado sem rótulo não recai no aberto do snapshot", () => {
    expect(
      resolvePublicOpenStatus({
        ...baseInput,
        base: { open: true, todayHours: null },
        status: { isOpen: false, nextOpening: null },
      }),
    ).toEqual({ open: false, todayHours: null });
  });

  it("RPC fechado mostra próxima abertura", () => {
    expect(
      resolvePublicOpenStatus({
        ...baseInput,
        base: { open: false, todayHours: null },
        status: {
          isOpen: false,
          nextOpening: { opens_at: "08:00:00" },
        },
      }),
    ).toEqual({ open: false, todayHours: "Próxima abertura às 08:00" });
  });

  it("tudo provado e aberto preserva aberto e horário", () => {
    expect(resolvePublicOpenStatus(baseInput)).toEqual({
      open: true,
      todayHours: "08:00 – 18:00",
    });
  });

  it("sem horários cadastrados, status-base vale após config provada", () => {
    expect(
      resolvePublicOpenStatus({
        ...baseInput,
        base: { open: null, todayHours: null },
        status: null,
        statusKnown: false,
        hasOpeningHours: false,
      }),
    ).toEqual({ open: null, todayHours: null });
  });
});

describe("publicOpenStatusLabel (onda 295A)", () => {
  it("desconhecido com horário não vira 'não informado' nem aberto", () => {
    expect(publicOpenStatusLabel({ open: null, todayHours: "08:00 – 18:00" })).toBe(
      "Horário não confirmado",
    );
    expect(publicOpenStatusLabel({ open: null, todayHours: null })).toBe(
      "Horário não informado",
    );
    expect(publicOpenStatusLabel({ open: false, todayHours: null })).toBe(
      "Fechado agora",
    );
  });
});
