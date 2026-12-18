import { describe, expect, it, vi } from "vitest";

vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { MobilityDispatchConfigService } from "../MobilityDispatchConfigService";

describe("createContext vocabulário fail-closed (onda49)", () => {
  it("modos e origens do vocabulário SSOT nascem intactos", () => {
    expect(
      MobilityDispatchConfigService.createContext({
        ride_mode: "motoboy",
        source_type: "gastronomy",
        is_scheduled: false,
      }),
    ).toMatchObject({ rideMode: "motoboy", sourceType: "gastronomy" });
    expect(
      MobilityDispatchConfigService.createContext({
        ride_mode: "ride",
        source_type: "business",
        is_scheduled: false,
      }),
    ).toMatchObject({ rideMode: "ride", sourceType: "business" });
    expect(
      MobilityDispatchConfigService.createContext({
        ride_mode: "ride",
        source_type: "service",
        is_scheduled: false,
      }).sourceType,
    ).toBe("service");
  });

  it("ausente/vazio não ganha default legado (onda 305B)", () => {
    expect(() => MobilityDispatchConfigService.createContext({})).toThrow(
      /ride_mode/,
    );
    expect(() =>
      MobilityDispatchConfigService.createContext({
        ride_mode: null,
        source_type: "",
      }),
    ).toThrow(/ride_mode/);
    expect(() =>
      MobilityDispatchConfigService.createContext({
        ride_mode: "ride",
        source_type: "passenger",
      }),
    ).toThrow(/is_scheduled/);
  });

  it("ride_mode desconhecido não nasce tipado nem vira exclusive_offer", () => {
    for (const ride_mode of ["delivery", "MOTOBOY", "shared", " ride"]) {
      expect(() =>
        MobilityDispatchConfigService.createContext({ ride_mode }),
      ).toThrow(/ride_mode/);
    }
  });

  it("source_type desconhecido não nasce como passageiro inventado", () => {
    for (const source_type of ["partner", "PASSENGER", "gastronomia"]) {
      expect(() =>
        MobilityDispatchConfigService.createContext({
          ride_mode: "motoboy",
          source_type,
        }),
      ).toThrow(/source_type/);
    }
  });

  it("contexto nascido válido passa no validateContext e na estratégia", () => {
    const context = MobilityDispatchConfigService.createContext({
      ride_mode: "motoboy",
      source_type: "passenger",
      is_scheduled: false,
    });
    expect(MobilityDispatchConfigService.validateContext(context).valid).toBe(
      true,
    );
    expect(MobilityDispatchConfigService.determineStrategy(context)).toBe(
      "open_board",
    );
  });

  it("agendamento válido preserva scheduledFor e inverte isImmediate", () => {
    const context = MobilityDispatchConfigService.createContext({
      ride_mode: "ride",
      source_type: "passenger",
      is_scheduled: true,
      scheduled_for: "2026-12-20T12:00:00.000Z",
    });
    expect(context).toMatchObject({
      isScheduled: true,
      isImmediate: false,
      scheduledFor: "2026-12-20T12:00:00.000Z",
    });
  });
});

describe("agendamento e estratégia fail-closed (onda51)", () => {
  const svc = MobilityDispatchConfigService;
  const future = "2026-12-20T12:00:00.000Z";

  it("is_scheduled truthy não-booleano não nasce agendado", () => {
    for (const is_scheduled of ["false", "true", 1, {}]) {
      expect(() =>
        svc.createContext({
          ride_mode: "ride",
          source_type: "passenger",
          is_scheduled: is_scheduled as never,
          scheduled_for: future,
        }),
      ).toThrow(/is_scheduled/);
    }
  });

  it("agendado sem data válida não nasce reservation_board", () => {
    for (const scheduled_for of [undefined, null, "", "lixo", "2026-13-40"]) {
      expect(() =>
        svc.createContext({
          ride_mode: "ride",
          source_type: "passenger",
          is_scheduled: true,
          scheduled_for,
        }),
      ).toThrow(/scheduled_for/);
    }
    expect(() =>
      svc.createContext({
        ride_mode: "ride",
        source_type: "passenger",
        is_scheduled: false,
        scheduled_for: 123 as never,
      }),
    ).toThrow(/scheduled_for/);
  });

  it("imediato não carrega scheduledFor residual; agendado válido preserva", () => {
    expect(
      svc.createContext({
        ride_mode: "ride",
        source_type: "passenger",
        is_scheduled: false,
        scheduled_for: future,
      }),
    ).toMatchObject({ isScheduled: false, isImmediate: true });
    expect(
      svc.createContext({
        ride_mode: "ride",
        source_type: "passenger",
        is_scheduled: false,
        scheduled_for: future,
      }).scheduledFor,
    ).toBeUndefined();
    expect(
      svc.determineStrategy(
        svc.createContext({
          ride_mode: "motoboy",
          source_type: "business",
          is_scheduled: true,
          scheduled_for: future,
        }),
      ),
    ).toBe("reservation_board");
  });

  it("validateContext reprova data inválida em vez de aprovar por NaN", () => {
    const result = svc.validateContext({
      rideMode: "ride",
      sourceType: "passenger",
      isScheduled: true,
      isImmediate: false,
      scheduledFor: "lixo",
    });
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/scheduled_for/);
  });

  it("determineStrategy não inventa exclusive_offer p/ contexto inválido", () => {
    const base = {
      sourceType: "passenger" as const,
      isScheduled: false,
      isImmediate: true,
    };
    expect(() =>
      svc.determineStrategy({ ...base, rideMode: "shared" as never }),
    ).toThrow(/dispatch/i);
    expect(() =>
      svc.determineStrategy({
        ...base,
        rideMode: "ride",
        isImmediate: false,
      }),
    ).toThrow(/dispatch/i);
    expect(() =>
      svc.determineStrategy({
        ...base,
        rideMode: "ride",
        isScheduled: true,
        isImmediate: true,
        scheduledFor: future,
      }),
    ).toThrow(/dispatch/i);
    expect(() =>
      svc.determineStrategy({
        ...base,
        rideMode: "ride",
        isScheduled: "false" as never,
        isImmediate: false,
        scheduledFor: future,
      }),
    ).toThrow(/dispatch/i);
    expect(() =>
      svc.determineStrategy({
        ...base,
        rideMode: "ride",
        isScheduled: true,
        isImmediate: false,
        scheduledFor: "lixo",
      }),
    ).toThrow(/dispatch|scheduled/i);
  });

  it("estratégias legítimas seguem intactas", () => {
    expect(
      svc.determineStrategy(svc.createContext({ ride_mode: "ride", source_type: "passenger", is_scheduled: false })),
    ).toBe("exclusive_offer");
    expect(
      svc.determineStrategy(svc.createContext({ ride_mode: "motoboy", source_type: "business", is_scheduled: false })),
    ).toBe("open_board");
    expect(
      svc.determineStrategy(
        svc.createContext({
          ride_mode: "ride",
          source_type: "passenger",
          is_scheduled: true,
          scheduled_for: future,
        }),
      ),
    ).toBe("reservation_board");
  });
});
