/**
 * Que veículo faz qual serviço.
 *
 * Decisão de produto: moto só faz entrega, passageiro só viaja de carro.
 * Este arquivo é a referência da regra na interface. A autoridade é o banco
 * (constraint driver_data_passenger_rides_car_only): aqui só evitamos que a
 * pessoa preencha um cadastro que o servidor vai recusar.
 */
export type MobilityService = "passageiro" | "entrega";

export const PASSENGER_VEHICLE_TYPES = ["car"] as const;
export const DELIVERY_VEHICLE_TYPES = [
  "motorcycle",
  "car",
  "van",
  "truck",
] as const;

export const PASSENGER_VEHICLE_REQUIRED_MESSAGE =
  "Para levar passageiro, o veículo precisa ser carro. Moto faz só entrega.";

/** Veículo ausente ou desconhecido nunca libera passageiro. */
export function canVehicleCarryPassengers(
  vehicleType: string | null | undefined,
): boolean {
  return (PASSENGER_VEHICLE_TYPES as readonly string[]).includes(
    vehicleType ?? "",
  );
}

export function getVehicleTypesForService(
  service: MobilityService,
): readonly string[] {
  return service === "passageiro"
    ? PASSENGER_VEHICLE_TYPES
    : DELIVERY_VEHICLE_TYPES;
}
