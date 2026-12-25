import { describe, expect, it } from "vitest";
import { partitionActiveDriverRides } from "../driverActiveRidePartition";

const both = { canAcceptRideOffers: true, canAcceptDeliveryOffers: true };

describe("partitionActiveDriverRides (onda 315B)", () => {
  it("modo nao provado (null/ausente/desconhecido) nao vira corrida de passageiro", () => {
    const rides = [
      { id: "p1", ride_mode: "ride" },
      { id: "d1", ride_mode: "motoboy" },
      { id: "n1", ride_mode: null },
      { id: "n2" },
      { id: "n3", ride_mode: "delivery" },
      { id: "n4", ride_mode: "MOTOBOY" },
      { id: "n5", ride_mode: "" },
    ];

    const { activeRides, activeDeliveries } = partitionActiveDriverRides(
      rides,
      both,
    );

    expect(activeRides.map((ride) => ride.id)).toEqual(["p1"]);
    expect(activeDeliveries.map((ride) => ride.id)).toEqual(["d1"]);
  });

  it("capabilities gateiam cada lista sem vazar para a outra", () => {
    const rides = [
      { id: "p1", ride_mode: "ride" },
      { id: "d1", ride_mode: "motoboy" },
    ];

    expect(
      partitionActiveDriverRides(rides, {
        canAcceptRideOffers: false,
        canAcceptDeliveryOffers: true,
      }),
    ).toEqual({ activeRides: [], activeDeliveries: [rides[1]] });

    expect(
      partitionActiveDriverRides(rides, {
        canAcceptRideOffers: true,
        canAcceptDeliveryOffers: false,
      }),
    ).toEqual({ activeRides: [rides[0]], activeDeliveries: [] });
  });

  it("lista vazia continua vazia nas duas listas", () => {
    expect(partitionActiveDriverRides([], both)).toEqual({
      activeRides: [],
      activeDeliveries: [],
    });
  });
});
