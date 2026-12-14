import type { RideRequest } from "@/core/mobility/types/types";
import type { RideSearchSnapshotRow } from "@/core/mobility/services/RideSearchSnapshotReadModel";
import type { SharedRideData } from "@/core/safety/types";
import {
  DEV_BYPASS_DRIVER_PROFILE_ID,
  DEV_BYPASS_PASSENGER_PROFILE_ID,
} from "@/core/session/dev/devAuthBypass";

/**
 * DEV-ONLY example fixtures for the passenger area (onda-pc-1, frente
 * dev-bypass-passageiro).
 *
 * These fixtures are returned INSTEAD of Supabase calls only while the dev
 * auth bypass gate is active (`isDevAuthBypassEnabled`), and only for the
 * stub user / the fixture ride ids below — every other identity or id
 * follows the real path untouched. Outside the gate, nothing in this module
 * is ever read.
 *
 * Persona: Mariana Duarte (passenger profile stub, Nordeste de Amaralina),
 * rating 4.8. The showcases CONVERSE with the driver package
 * (`devDriverMocks`): the driver arriving for her right now is Carlos
 * Menezes (Fiat Cronos 1.3, BRA2E19, 4.9) — the fixture ride
 * `dev-pax-ativa-1` is the very request that appears as the pending offer
 * (Nordeste de Amaralina -> Rio Vermelho, R$ 23,90) in the driver showcase,
 * already accepted there; and her completed ride from this morning
 * (`dev-pax-hoje-1`, R$ 18,50) is the same event as the driver fixture's
 * first ride of today, whose passenger is "Mariana S.".
 *
 * Consistency rule: the passenger stats (total / completed) are COMPUTED by
 * the pages from this same list, and every displayed fare is the ride's own
 * `final_price`/`suggested_price` — so the numbers close by construction:
 *  - completed fares: 18,50 + 19,60 + 14,30 + 15,80 + 24,80 = R$ 93,00
 *  - totals: 8 rides listed, 5 completed, 1 cancelled, 2 open.
 * All people, plates and values are invented showcase data — never real.
 * No phone numbers in the fixtures (deliberate, same rule as the other two
 * packages: an invented phone can belong to a real person).
 */

export const DEV_PASSENGER_RATING = 4.8;

/** Public share token that serves the TrackRidePage showcase fixture. */
export const DEV_PASSENGER_SHARE_TOKEN = "dev-exemplo";

const CARLOS_DRIVER: NonNullable<RideRequest["driver"]> = {
  id: DEV_BYPASS_DRIVER_PROFILE_ID,
  name: "Carlos Menezes",
  phone: null,
  profile: { avatar_url: null },
  vehicle_model: "Fiat Cronos 1.3",
  vehicle_plate: "BRA2E19",
  rating: 4.9,
};

function otherDriver(spec: {
  idSuffix: string;
  name: string;
  vehicleModel: string;
  vehiclePlate: string;
  rating: number;
}): NonNullable<RideRequest["driver"]> {
  return {
    id: `00000000-0000-4000-8000-000000000${spec.idSuffix}`,
    name: spec.name,
    phone: null,
    profile: { avatar_url: null },
    vehicle_model: spec.vehicleModel,
    vehicle_plate: spec.vehiclePlate,
    rating: spec.rating,
  };
}

const ROBERTO_DRIVER = otherDriver({
  idSuffix: "101",
  name: "Roberto Almeida",
  vehicleModel: "VW Gol 1.0",
  vehiclePlate: "QPL4F27",
  rating: 4.8,
});

const JULIANA_DRIVER = otherDriver({
  idSuffix: "102",
  name: "Juliana Prado",
  vehicleModel: "Hyundai HB20",
  vehiclePlate: "RTX2B48",
  rating: 5.0,
});

const MARCOS_DRIVER = otherDriver({
  idSuffix: "103",
  name: "Marcos Teixeira",
  vehicleModel: "Chevrolet Onix",
  vehiclePlate: "PQN7D13",
  rating: 4.7,
});

function at(dayOffset: number, hour: number, minute: number, base: Date): Date {
  const date = new Date(base);
  date.setDate(date.getDate() - dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date;
}

interface RideSpec {
  id: string;
  status: RideRequest["status"];
  origin: string;
  destination: string;
  originLat: number;
  originLng: number;
  destinationLat: number;
  destinationLng: number;
  createdAt: Date;
  updatedAt: Date;
  driver?: NonNullable<RideRequest["driver"]>;
  driverProfileId?: string;
  suggestedPrice?: number;
  finalPrice?: number;
  distanceKm?: number;
  estimatedDuration?: number;
  actualDuration?: number;
  paymentMethod: string;
  rating?: number | null;
  passengerConfirmedAt?: Date | null;
  driverAssignedAt?: Date | null;
  acceptedAt?: Date | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
  cancelledAt?: Date | null;
  cancellationReason?: string | null;
  observation?: string | null;
}

function ride(spec: RideSpec): RideRequest {
  return {
    id: spec.id,
    passenger_profile_id: DEV_BYPASS_PASSENGER_PROFILE_ID,
    driver_profile_id: spec.driverProfileId,
    source_id: null,
    source_type: "passenger",
    ride_mode: "ride",
    type: "ride",
    origin: spec.origin,
    destination: spec.destination,
    pickup_address: spec.origin,
    dropoff_address: spec.destination,
    origin_address: spec.origin,
    destination_address: spec.destination,
    origin_lat: spec.originLat,
    origin_lng: spec.originLng,
    destination_lat: spec.destinationLat,
    destination_lng: spec.destinationLng,
    status: spec.status,
    estimated_price: spec.suggestedPrice,
    suggested_price: spec.suggestedPrice,
    final_price: spec.finalPrice,
    distance_km: spec.distanceKm,
    estimated_duration: spec.estimatedDuration,
    actual_duration: spec.actualDuration,
    rating: spec.rating ?? null,
    passenger_confirmed: spec.passengerConfirmedAt != null,
    passenger_confirmed_at: spec.passengerConfirmedAt?.toISOString() ?? null,
    driver: spec.driver ?? null,
    driver_profile: spec.driver ? { name: spec.driver.name ?? null } : null,
    passenger: {
      id: DEV_BYPASS_PASSENGER_PROFILE_ID,
      name: "Mariana Duarte",
      phone: null,
      avatar_url: null,
      neighborhood: "Nordeste de Amaralina",
    },
    driver_assigned_at: spec.driverAssignedAt?.toISOString() ?? null,
    passenger_on_board_at: null,
    payment_method: spec.paymentMethod,
    // Mirrors the read model exactly: RideRequestContractMapper always emits
    // "pending" (there is no payment source of truth for rides today).
    payment_status: "pending",
    departure_time: null,
    observation: spec.observation ?? null,
    accepted_at: spec.acceptedAt?.toISOString() ?? null,
    started_at: spec.startedAt?.toISOString() ?? null,
    completed_at: spec.completedAt?.toISOString() ?? null,
    cancelled_at: spec.cancelledAt?.toISOString() ?? null,
    cancellation_reason: spec.cancellationReason ?? null,
    created_at: spec.createdAt.toISOString(),
    updated_at: spec.updatedAt.toISOString(),
  };
}

const NORDESTE = { lat: -12.9969, lng: -38.4731 };
const RIO_VERMELHO = { lat: -13.0102, lng: -38.4848 };
const BARRA = { lat: -13.0103, lng: -38.5327 };
const PELOURINHO = { lat: -12.9711, lng: -38.5108 };
const CANELA = { lat: -12.978, lng: -38.517 };
const CAMPO_GRANDE = { lat: -12.9857, lng: -38.5217 };
const GRACA = { lat: -12.9989, lng: -38.5253 };
const VITORIA = { lat: -13.01, lng: -38.528 };
const STELLA_MARIS = { lat: -12.94, lng: -38.338 };
const ITAPUA = { lat: -12.9531, lng: -38.3653 };
const PITUBA = { lat: -12.9964, lng: -38.4597 };

export function buildDevPassengerRides(now: Date = new Date()): RideRequest[] {
  const rides: RideRequest[] = [
    // Buscando motorista agora (pedida ha ~2 min, sem motorista ainda).
    ride({
      id: "dev-pax-buscando-1",
      status: "searching_driver",
      origin: "Nordeste de Amaralina",
      destination: "Barra",
      originLat: NORDESTE.lat,
      originLng: NORDESTE.lng,
      destinationLat: BARRA.lat,
      destinationLng: BARRA.lng,
      createdAt: new Date(now.getTime() - 2 * 60_000),
      updatedAt: new Date(now.getTime() - 2 * 60_000),
      suggestedPrice: 21.5,
      distanceKm: 7.4,
      estimatedDuration: 19,
      paymentMethod: "pix",
    }),
    // Em andamento: Carlos Menezes aceitou e esta a caminho (ha ~8 min).
    // E o pedido que, na vitrine do motorista, aparece como oferta pendente
    // de R$ 23,90 (Nordeste de Amaralina -> Rio Vermelho).
    ride({
      id: "dev-pax-ativa-1",
      status: "driver_arriving",
      origin: "Nordeste de Amaralina",
      destination: "Rio Vermelho",
      originLat: NORDESTE.lat,
      originLng: NORDESTE.lng,
      destinationLat: RIO_VERMELHO.lat,
      destinationLng: RIO_VERMELHO.lng,
      createdAt: new Date(now.getTime() - 12 * 60_000),
      updatedAt: new Date(now.getTime() - 1 * 60_000),
      driver: CARLOS_DRIVER,
      driverProfileId: DEV_BYPASS_DRIVER_PROFILE_ID,
      suggestedPrice: 23.9,
      distanceKm: 3.1,
      estimatedDuration: 11,
      paymentMethod: "pix",
      driverAssignedAt: new Date(now.getTime() - 10 * 60_000),
      acceptedAt: new Date(now.getTime() - 8 * 60_000),
    }),
    // Hoje de manha — o MESMO evento da 1a corrida de hoje do Carlos na
    // vitrine do motorista (passageira "Mariana S.", R$ 18,50).
    ride({
      id: "dev-pax-hoje-1",
      status: "completed",
      origin: "Nordeste de Amaralina",
      destination: "Rio Vermelho",
      originLat: NORDESTE.lat,
      originLng: NORDESTE.lng,
      destinationLat: RIO_VERMELHO.lat,
      destinationLng: RIO_VERMELHO.lng,
      createdAt: at(0, 8, 12, now),
      updatedAt: at(0, 8, 34, now),
      driver: CARLOS_DRIVER,
      driverProfileId: DEV_BYPASS_DRIVER_PROFILE_ID,
      suggestedPrice: 18.5,
      finalPrice: 18.5,
      distanceKm: 3.1,
      estimatedDuration: 11,
      actualDuration: 20,
      paymentMethod: "pix",
      rating: 5,
      passengerConfirmedAt: at(0, 8, 36, now),
      driverAssignedAt: at(0, 8, 13, now),
      acceptedAt: at(0, 8, 14, now),
      startedAt: at(0, 8, 16, now),
      completedAt: at(0, 8, 34, now),
    }),
    // Ontem — concluida e confirmada, mas SEM avaliacao da passageira:
    // e ela que alimenta o cartao "Avalie sua corrida" da pagina.
    ride({
      id: "dev-pax-ontem-1",
      status: "completed",
      origin: "Rio Vermelho",
      destination: "Pelourinho",
      originLat: RIO_VERMELHO.lat,
      originLng: RIO_VERMELHO.lng,
      destinationLat: PELOURINHO.lat,
      destinationLng: PELOURINHO.lng,
      createdAt: at(1, 18, 20, now),
      updatedAt: at(1, 18, 44, now),
      driver: ROBERTO_DRIVER,
      driverProfileId: ROBERTO_DRIVER.id ?? undefined,
      suggestedPrice: 19.6,
      finalPrice: 19.6,
      distanceKm: 4.6,
      estimatedDuration: 16,
      actualDuration: 22,
      paymentMethod: "cartao",
      rating: null,
      passengerConfirmedAt: at(1, 18, 50, now),
      driverAssignedAt: at(1, 18, 22, now),
      acceptedAt: at(1, 18, 23, now),
      startedAt: at(1, 18, 26, now),
      completedAt: at(1, 18, 44, now),
    }),
    // Ontem de manha.
    ride({
      id: "dev-pax-ontem-2",
      status: "completed",
      origin: "Canela",
      destination: "Campo Grande",
      originLat: CANELA.lat,
      originLng: CANELA.lng,
      destinationLat: CAMPO_GRANDE.lat,
      destinationLng: CAMPO_GRANDE.lng,
      createdAt: at(1, 9, 5, now),
      updatedAt: at(1, 9, 26, now),
      driver: JULIANA_DRIVER,
      driverProfileId: JULIANA_DRIVER.id ?? undefined,
      suggestedPrice: 14.3,
      finalPrice: 14.3,
      distanceKm: 1.8,
      estimatedDuration: 8,
      actualDuration: 19,
      paymentMethod: "pix",
      rating: 5,
      passengerConfirmedAt: at(1, 9, 30, now),
      driverAssignedAt: at(1, 9, 7, now),
      acceptedAt: at(1, 9, 8, now),
      startedAt: at(1, 9, 10, now),
      completedAt: at(1, 9, 26, now),
    }),
    // Cancelada pela passageira ha 2 dias (historico, sem custo).
    ride({
      id: "dev-pax-cancelada-1",
      status: "cancelled_by_passenger",
      origin: "Pituba",
      destination: "Rio Vermelho",
      originLat: PITUBA.lat,
      originLng: PITUBA.lng,
      destinationLat: RIO_VERMELHO.lat,
      destinationLng: RIO_VERMELHO.lng,
      createdAt: at(2, 16, 40, now),
      updatedAt: at(2, 16, 46, now),
      suggestedPrice: 20.0,
      distanceKm: 5.2,
      estimatedDuration: 15,
      paymentMethod: "pix",
      cancelledAt: at(2, 16, 46, now),
      cancellationReason: "Mudança de planos",
    }),
    // Ha 3 dias.
    ride({
      id: "dev-pax-3d-1",
      status: "completed",
      origin: "Graça",
      destination: "Vitória",
      originLat: GRACA.lat,
      originLng: GRACA.lng,
      destinationLat: VITORIA.lat,
      destinationLng: VITORIA.lng,
      createdAt: at(3, 19, 10, now),
      updatedAt: at(3, 19, 31, now),
      driver: MARCOS_DRIVER,
      driverProfileId: MARCOS_DRIVER.id ?? undefined,
      suggestedPrice: 15.8,
      finalPrice: 15.8,
      distanceKm: 1.6,
      estimatedDuration: 7,
      actualDuration: 18,
      paymentMethod: "dinheiro",
      rating: 4,
      passengerConfirmedAt: at(3, 19, 40, now),
      driverAssignedAt: at(3, 19, 12, now),
      acceptedAt: at(3, 19, 13, now),
      startedAt: at(3, 19, 15, now),
      completedAt: at(3, 19, 31, now),
    }),
    // Ha 5 dias — segunda corrida com o Carlos no historico dela.
    ride({
      id: "dev-pax-5d-1",
      status: "completed",
      origin: "Stella Maris",
      destination: "Itapuã",
      originLat: STELLA_MARIS.lat,
      originLng: STELLA_MARIS.lng,
      destinationLat: ITAPUA.lat,
      destinationLng: ITAPUA.lng,
      createdAt: at(5, 15, 40, now),
      updatedAt: at(5, 16, 12, now),
      driver: CARLOS_DRIVER,
      driverProfileId: DEV_BYPASS_DRIVER_PROFILE_ID,
      suggestedPrice: 24.8,
      finalPrice: 24.8,
      distanceKm: 4.9,
      estimatedDuration: 14,
      actualDuration: 29,
      paymentMethod: "cartao",
      rating: 5,
      passengerConfirmedAt: at(5, 16, 15, now),
      driverAssignedAt: at(5, 15, 42, now),
      acceptedAt: at(5, 15, 43, now),
      startedAt: at(5, 15, 45, now),
      completedAt: at(5, 16, 12, now),
    }),
  ];

  return rides;
}

export function buildDevPassengerRideById(
  rideId: string,
  now: Date = new Date(),
): RideRequest | null {
  return buildDevPassengerRides(now).find((r) => r.id === rideId) ?? null;
}

/**
 * Closed subset served to `getUserRideHistory` under the gate — mirrors the
 * server-side `.in("status", QUERYABLE_CLOSED_RIDE_STATUSES)` cut (canonical
 * terminal states + the legacy `cancelled`).
 */
const DEV_CLOSED_STATUSES = new Set<string>([
  "completed",
  "delivered",
  "cancelled_by_passenger",
  "cancelled_by_driver",
  "expired",
  "failed",
  "cancelled",
]);

export function buildDevPassengerHistory(
  now: Date = new Date(),
): RideRequest[] {
  return buildDevPassengerRides(now).filter((r) =>
    DEV_CLOSED_STATUSES.has(r.status),
  );
}

/**
 * Search snapshot for BuscandoMotoristaPage, in the exact
 * `RideSearchSnapshotRow` shape `getRideWithAddresses` returns (address
 * summaries + location names + offered price).
 */
export function buildDevPassengerSearchSnapshot(
  rideId: string,
  now: Date = new Date(),
): RideSearchSnapshotRow | null {
  const ride = buildDevPassengerRideById(rideId, now);
  if (!ride) return null;
  return {
    id: ride.id,
    status: ride.status,
    suggested_price: ride.suggested_price ?? null,
    pickup_address: {
      street: ride.origin_address,
      latitude: ride.origin_lat,
      longitude: ride.origin_lng,
    },
    dropoff_address: {
      street: ride.destination_address,
      latitude: ride.destination_lat,
      longitude: ride.destination_lng,
    },
    pickup_location: { name: ride.origin ?? null },
    dropoff_location: { name: ride.destination ?? null },
  };
}

/**
 * Public tracking fixture for TrackRidePage, served only for the share
 * token `dev-exemplo`. Mirrors `dev-pax-ativa-1`: Carlos Menezes is on his
 * way to pick Mariana up in Nordeste de Amaralina, heading to Rio Vermelho.
 * The position is a fixed point between the two neighborhoods — there is no
 * real driver behind it (see the package report's limits).
 */
export function buildDevSharedRideData(now: Date = new Date()): SharedRideData {
  return {
    rideId: "dev-pax-ativa-1",
    status: "driver_arriving",
    origin: "Nordeste de Amaralina",
    destination: "Rio Vermelho",
    driverName: "Carlos Menezes",
    vehicleModel: "Fiat Cronos 1.3",
    vehiclePlate: "BRA2E19",
    currentLocation: {
      latitude: -13.0012,
      longitude: -38.4805,
      timestamp: now.toISOString(),
    },
    estimatedArrival: new Date(now.getTime() + 6 * 60_000).toISOString(),
  };
}
