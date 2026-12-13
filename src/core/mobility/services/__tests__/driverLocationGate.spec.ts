import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  DRIVER_ACCURACY_MAX,
  DRIVER_ALTITUDE_MAX,
  DRIVER_ALTITUDE_MIN,
  DRIVER_HEADING_MAX,
  DRIVER_SPEED_MAX,
  sanitizeDriverAvailabilityInput,
  sanitizeDriverLocationInput,
} from "../driverLocationInput";

const brokerMock = vi.fn();
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: (...args: unknown[]) => brokerMock(...args),
}));

import { MobilityRpcService } from "../MobilityRpcService";

const DRIVER_ID = "123e4567-e89b-12d3-a456-426614174002";
const LAT = -12.9711;
const LNG = -38.5016;

describe("portao da posicao do motorista — puros: localizacao (onda49)", () => {
  it("posicao valida passa integral; telemetria valida viaja junto", () => {
    expect(
      sanitizeDriverLocationInput({
        driverProfileId: DRIVER_ID,
        lat: LAT,
        lng: LNG,
        accuracy: 12,
        heading: 90,
        speed: 40,
        altitude: 5,
      }),
    ).toEqual({
      driverProfileId: DRIVER_ID,
      lat: LAT,
      lng: LNG,
      accuracy: 12,
      heading: 90,
      speed: 40,
      altitude: 5,
    });
    // Extremos do globo e das faixas do broker valem.
    expect(
      sanitizeDriverLocationInput({
        driverProfileId: DRIVER_ID,
        lat: 90,
        lng: -180,
        accuracy: DRIVER_ACCURACY_MAX,
        heading: DRIVER_HEADING_MAX,
        speed: DRIVER_SPEED_MAX,
        altitude: DRIVER_ALTITUDE_MIN,
      }),
    ).toEqual({
      driverProfileId: DRIVER_ID,
      lat: 90,
      lng: -180,
      accuracy: 100000,
      heading: 360,
      speed: 1000,
      altitude: -1000,
    });
    expect(
      sanitizeDriverLocationInput({
        driverProfileId: DRIVER_ID,
        lat: -90,
        lng: 180,
        altitude: DRIVER_ALTITUDE_MAX,
      }),
    ).toEqual({ driverProfileId: DRIVER_ID, lat: -90, lng: 180, altitude: 20000 });
  });

  it("coordenada sem prova recusa em PT: ausente, NaN, infinita, fora do globo, tipo errado", () => {
    for (const lat of [undefined, null, NaN, Infinity, -Infinity, 90.0001, -90.0001, "x", {}]) {
      expect(() =>
        sanitizeDriverLocationInput({ driverProfileId: DRIVER_ID, lat, lng: LNG }),
      ).toThrow(/Latitude do motorista inválida/);
    }
    for (const lng of [undefined, null, NaN, Infinity, 180.0001, -180.0001, "x", []]) {
      expect(() =>
        sanitizeDriverLocationInput({ driverProfileId: DRIVER_ID, lat: LAT, lng }),
      ).toThrow(/Longitude do motorista inválida/);
    }
    expect(() =>
      sanitizeDriverLocationInput({ driverProfileId: "nao-e-uuid", lat: LAT, lng: LNG }),
    ).toThrow(/Perfil do motorista inválido/);
  });

  it("telemetria opcional sem prova e descartada, nunca inventada: a posicao provada viaja", () => {
    // heading NaN e o GPS parado (contrato da Geolocation API); accuracy
    // negativa, speed acima da faixa e altitude absurda sao sensor sem
    // prova — nenhum deles pode derrubar a publicacao da posicao.
    expect(
      sanitizeDriverLocationInput({
        driverProfileId: DRIVER_ID,
        lat: LAT,
        lng: LNG,
        accuracy: -1,
        heading: NaN,
        speed: DRIVER_SPEED_MAX + 1,
        altitude: DRIVER_ALTITUDE_MAX + 1,
      }),
    ).toEqual({ driverProfileId: DRIVER_ID, lat: LAT, lng: LNG });
    expect(
      sanitizeDriverLocationInput({
        driverProfileId: DRIVER_ID,
        lat: LAT,
        lng: LNG,
        accuracy: "12",
        heading: Infinity,
        speed: null,
        altitude: undefined,
      }),
    ).toEqual({ driverProfileId: DRIVER_ID, lat: LAT, lng: LNG });
    // Valor provado ao lado de valor sujo: so o provado viaja.
    expect(
      sanitizeDriverLocationInput({
        driverProfileId: DRIVER_ID,
        lat: LAT,
        lng: LNG,
        accuracy: 8,
        heading: 361,
      }),
    ).toEqual({ driverProfileId: DRIVER_ID, lat: LAT, lng: LNG, accuracy: 8 });
  });
});

describe("portao da posicao do motorista — puros: disponibilidade (onda49)", () => {
  it("acoes e modos do conjunto fechado passam; heartbeat sem coordenadas vale", () => {
    for (const availabilityAction of [
      "go_online",
      "go_offline",
      "set_available",
      "pause_available",
      "heartbeat",
    ] as const) {
      const input =
        availabilityAction === "set_available"
          ? { driverProfileId: DRIVER_ID, availabilityAction, lat: LAT, lng: LNG }
          : { driverProfileId: DRIVER_ID, availabilityAction };
      expect(sanitizeDriverAvailabilityInput(input).availabilityAction).toBe(availabilityAction);
    }
    expect(
      sanitizeDriverAvailabilityInput({
        driverProfileId: DRIVER_ID,
        availabilityAction: "go_online",
        rideMode: "motoboy",
      }),
    ).toEqual({
      driverProfileId: DRIVER_ID,
      availabilityAction: "go_online",
      rideMode: "motoboy",
    });
    expect(
      sanitizeDriverAvailabilityInput({
        driverProfileId: DRIVER_ID,
        availabilityAction: "heartbeat",
      }),
    ).toEqual({ driverProfileId: DRIVER_ID, availabilityAction: "heartbeat" });
  });

  it("acao fora do conjunto e modo fora do conjunto recusam em PT", () => {
    for (const availabilityAction of ["online", "SET_AVAILABLE", "", 42, undefined]) {
      expect(() =>
        sanitizeDriverAvailabilityInput({ driverProfileId: DRIVER_ID, availabilityAction }),
      ).toThrow(/Ação de disponibilidade inválida/);
    }
    expect(() =>
      sanitizeDriverAvailabilityInput({
        driverProfileId: DRIVER_ID,
        availabilityAction: "go_online",
        rideMode: "bike",
      }),
    ).toThrow(/Modo de corrida inválido/);
  });

  it("par e unidade: metade recusa, set_available sem par recusa, par sujo recusa", () => {
    expect(() =>
      sanitizeDriverAvailabilityInput({
        driverProfileId: DRIVER_ID,
        availabilityAction: "go_online",
        lat: LAT,
      }),
    ).toThrow(/Coordenadas do motorista incompletas/);
    expect(() =>
      sanitizeDriverAvailabilityInput({
        driverProfileId: DRIVER_ID,
        availabilityAction: "heartbeat",
        lng: LNG,
      }),
    ).toThrow(/Coordenadas do motorista incompletas/);
    expect(() =>
      sanitizeDriverAvailabilityInput({
        driverProfileId: DRIVER_ID,
        availabilityAction: "set_available",
      }),
    ).toThrow(/Coordenadas válidas são obrigatórias para ficar disponível/);
    expect(() =>
      sanitizeDriverAvailabilityInput({
        driverProfileId: DRIVER_ID,
        availabilityAction: "set_available",
        lat: NaN,
        lng: LNG,
      }),
    ).toThrow(/Latitude do motorista inválida/);
    expect(() =>
      sanitizeDriverAvailabilityInput({
        driverProfileId: DRIVER_ID,
        availabilityAction: "set_available",
        lat: LAT,
        lng: 999,
      }),
    ).toThrow(/Longitude do motorista inválida/);
  });
});

describe("portao da posicao do motorista — comportamento (onda49)", () => {
  beforeEach(() => {
    brokerMock.mockReset();
    brokerMock.mockResolvedValue({ success: true });
  });

  function lastCall(): { action: string; params: Record<string, unknown> } {
    return brokerMock.mock.calls[0][0] as {
      action: string;
      params: Record<string, unknown>;
    };
  }

  it("updateDriverLocation: broker recebe so a posicao provada e a telemetria provada", async () => {
    await MobilityRpcService.updateDriverLocation({
      driverProfileId: DRIVER_ID,
      lat: LAT,
      lng: LNG,
      accuracy: 10,
      heading: NaN,
      speed: 36,
      altitude: 999999,
    });
    expect(brokerMock).toHaveBeenCalledTimes(1);
    expect(lastCall().action).toBe("updateDriverLocation");
    expect(lastCall().params).toEqual({
      driverProfileId: DRIVER_ID,
      lat: LAT,
      lng: LNG,
      accuracy: 10,
      heading: undefined,
      speed: 36,
      altitude: undefined,
    });
  });

  it("updateDriverLocation sujo nunca chama o broker", async () => {
    await expect(
      MobilityRpcService.updateDriverLocation({
        driverProfileId: DRIVER_ID,
        lat: NaN,
        lng: LNG,
      }),
    ).rejects.toThrow(/Latitude do motorista inválida/);
    await expect(
      MobilityRpcService.updateDriverLocation({
        driverProfileId: DRIVER_ID,
        lat: LAT,
        lng: -181,
      }),
    ).rejects.toThrow(/Longitude do motorista inválida/);
    await expect(
      MobilityRpcService.updateDriverLocation({
        driverProfileId: "x",
        lat: LAT,
        lng: LNG,
      }),
    ).rejects.toThrow(/Perfil do motorista inválido/);
    expect(brokerMock).not.toHaveBeenCalled();
  });

  it("updateDriverAvailability: broker recebe acao, modo e par provados", async () => {
    await MobilityRpcService.updateDriverAvailability({
      driverProfileId: DRIVER_ID,
      availabilityAction: "set_available",
      rideMode: "ride",
      lat: LAT,
      lng: LNG,
    });
    expect(brokerMock).toHaveBeenCalledTimes(1);
    expect(lastCall().action).toBe("updateDriverAvailability");
    expect(lastCall().params).toEqual({
      driverProfileId: DRIVER_ID,
      availabilityAction: "set_available",
      rideMode: "ride",
      lat: LAT,
      lng: LNG,
    });
  });

  it("updateDriverAvailability sujo nunca chama o broker", async () => {
    await expect(
      MobilityRpcService.updateDriverAvailability({
        driverProfileId: DRIVER_ID,
        availabilityAction: "set_available",
      }),
    ).rejects.toThrow(/Coordenadas válidas são obrigatórias para ficar disponível/);
    await expect(
      MobilityRpcService.updateDriverAvailability({
        driverProfileId: DRIVER_ID,
        availabilityAction: "go_online",
        lat: LAT,
      }),
    ).rejects.toThrow(/Coordenadas do motorista incompletas/);
    await expect(
      MobilityRpcService.updateDriverAvailability({
        driverProfileId: DRIVER_ID,
        // Fronteira exportada: o tipo e so de compilacao.
        availabilityAction: "online" as never,
      }),
    ).rejects.toThrow(/Ação de disponibilidade inválida/);
    expect(brokerMock).not.toHaveBeenCalled();
  });

  it("heartbeat sem coordenadas continua valendo (presenca nao depende de posicao)", async () => {
    await MobilityRpcService.updateDriverAvailability({
      driverProfileId: DRIVER_ID,
      availabilityAction: "heartbeat",
    });
    expect(brokerMock).toHaveBeenCalledTimes(1);
    expect(lastCall().params.availabilityAction).toBe("heartbeat");
    expect(lastCall().params.lat).toBeUndefined();
    expect(lastCall().params.lng).toBeUndefined();
  });
});

describe("portao da posicao do motorista — fiacao (onda49)", () => {
  it("MobilityRpcService julga as duas acoes pelo juiz unico antes do broker", () => {
    const service = readFileSync(
      "src/core/mobility/services/MobilityRpcService.ts",
      "utf8",
    );
    expect(service).toContain("sanitizeDriverLocationInput(");
    expect(service).toContain("sanitizeDriverAvailabilityInput(");
    expect(service).toContain("from \"./driverLocationInput\"");
  });
});
