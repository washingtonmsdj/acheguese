import type { DriverDataRecord } from "@/core/mobility/types/DriverDataRecord";
import type { DriverEarningReadRow } from "@/core/mobility/services/DriverEarningsReadService";
import { DEV_BYPASS_DRIVER_PROFILE_ID } from "@/core/session/dev/devAuthBypass";

/**
 * DEV-ONLY example fixtures for the driver area (onda-pc-1, frente dev-bypass).
 *
 * These fixtures are returned INSTEAD of Supabase calls only while the dev
 * auth bypass gate is active (`isDevAuthBypassEnabled`). Outside the gate,
 * nothing in this module is ever read.
 *
 * Consistency rule: the dashboard earnings (today / week / month / total) are
 * COMPUTED by `useDriverDashboardBase` from the rides list, and the weekly
 * chart is computed from the earning rows — which are derived here from the
 * same rides. So the displayed totals always equal the sum of the ride
 * history by construction:
 *  - today:      R$ 18,50 + R$ 24,00 + R$ 31,75            = R$ 74,25
 *  - last 7 days: today + R$ 39,30 (ontem) + R$ 47,60 (-3d) + R$ 35,20 (-5d)
 *                                                             = R$ 196,35
 *  - total:      week + R$ 21,00 (-8d)                     = R$ 217,35
 * All people, plates and values are invented showcase data — never real.
 */

export const DEV_DRIVER_DATA: DriverDataRecord = {
  profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
  is_online: true,
  is_available: true,
  is_verified: true,
  background_check_status: "approved",
  // In production this field is overwritten by `withCanonicalAvailability`
  // from driver_availability.last_location_update; the dev gate returns
  // this fixture untouched, so the fixture is the only source — computed
  // at module load so the availability page's GPS tile always shows a
  // fresh timestamp (~4 minutes ago).
  last_location_update: new Date(Date.now() - 4 * 60_000).toISOString(),
  is_suspended: false,
  license_number: "DEV-CNH-00000000000",
  // Production records carry the CNH expiry and the documents-verified
  // timestamp (driverDataRecord maps both); the Cadastro page renders
  // the expiry in its "Conferencia de dados" card, where the fixture
  // fell back to "Nao informado" without it. Computed at module load
  // (far-future expiry, verification in the recent past) so the
  // showcase never ages into an expired license.
  license_expiry: new Date(Date.now() + 860 * 86_400_000)
    .toISOString()
    .slice(0, 10),
  documents_verified_at: new Date(
    Date.now() - 45 * 86_400_000,
  ).toISOString(),
  vehicle_model: "Fiat Cronos 1.3",
  vehicle_plate: "BRA2E19",
  vehicle_year: 2022,
  vehicle_color: "Prata",
  rating: 4.9,
  total_rides: 1284,
  total_rides_completed: 1247,
  total_rides_cancelled: 37,
  acceptance_rate: 96,
  cancellation_rate: 3,
  can_do_rides: true,
  can_do_delivery: false,
};

/** Ride shape consumed by the driver dashboard (mirrors the hook's MobilityRide). */
export interface DevDriverRide {
  id: string;
  status: string;
  type: string;
  ride_mode: string;
  origin: string;
  destination: string;
  passenger: { name: string; rating: number };
  final_price: number | null;
  price: number | null;
  suggested_price: number | null;
  payment_method: string;
  created_at: string;
  updated_at: string;
  completed_at?: string;
  [key: string]: unknown;
}

function at(dayOffset: number, hour: number, minute: number, base: Date): Date {
  const date = new Date(base);
  date.setDate(date.getDate() - dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date;
}

function completedRide(
  base: Date,
  spec: {
    id: string;
    dayOffset: number;
    startHour: number;
    startMinute: number;
    durationMinutes: number;
    origin: string;
    destination: string;
    passengerName: string;
    passengerRating: number;
    price: number;
    paymentMethod: string;
  },
): DevDriverRide {
  const start = at(spec.dayOffset, spec.startHour, spec.startMinute, base);
  const end = new Date(start.getTime() + spec.durationMinutes * 60_000);
  return {
    id: spec.id,
    status: "completed",
    type: "viagem",
    ride_mode: "ride",
    origin: spec.origin,
    destination: spec.destination,
    passenger: { name: spec.passengerName, rating: spec.passengerRating },
    final_price: spec.price,
    price: spec.price,
    suggested_price: null,
    payment_method: spec.paymentMethod,
    created_at: start.toISOString(),
    updated_at: end.toISOString(),
    completed_at: end.toISOString(),
  };
}

export function buildDevDriverRides(now: Date = new Date()): DevDriverRide[] {
  const rides: DevDriverRide[] = [
    // Hoje — soma R$ 74,25
    completedRide(now, {
      id: "dev-ride-hoje-1",
      dayOffset: 0, startHour: 8, startMinute: 12, durationMinutes: 22,
      origin: "Nordeste de Amaralina", destination: "Rio Vermelho",
      passengerName: "Mariana S.", passengerRating: 4.9,
      price: 18.5, paymentMethod: "pix",
    }),
    completedRide(now, {
      id: "dev-ride-hoje-2",
      dayOffset: 0, startHour: 10, startMinute: 5, durationMinutes: 36,
      origin: "Pituba", destination: "Itaigara",
      passengerName: "Carlos Eduardo", passengerRating: 5.0,
      price: 24.0, paymentMethod: "cartao",
    }),
    completedRide(now, {
      id: "dev-ride-hoje-3",
      dayOffset: 0, startHour: 13, startMinute: 20, durationMinutes: 32,
      origin: "Barra", destination: "Ondina",
      passengerName: "Fernanda L.", passengerRating: 4.8,
      price: 31.75, paymentMethod: "pix",
    }),
    // Ontem — soma R$ 39,30
    completedRide(now, {
      id: "dev-ride-ontem-1",
      dayOffset: 1, startHour: 9, startMinute: 15, durationMinutes: 27,
      origin: "Federação", destination: "Brotas",
      passengerName: "João Pedro", passengerRating: 4.7,
      price: 22.4, paymentMethod: "dinheiro",
    }),
    completedRide(now, {
      id: "dev-ride-ontem-2",
      dayOffset: 1, startHour: 17, startMinute: 48, durationMinutes: 19,
      origin: "Amaralina", destination: "Costa Azul",
      passengerName: "Aline R.", passengerRating: 5.0,
      price: 16.9, paymentMethod: "pix",
    }),
    // Há 3 dias — soma R$ 47,60
    completedRide(now, {
      id: "dev-ride-3d-1",
      dayOffset: 3, startHour: 8, startMinute: 2, durationMinutes: 41,
      origin: "Imbuí", destination: "Paralela",
      passengerName: "Bruno C.", passengerRating: 4.9,
      price: 28.0, paymentMethod: "cartao",
    }),
    completedRide(now, {
      id: "dev-ride-3d-2",
      dayOffset: 3, startHour: 19, startMinute: 26, durationMinutes: 24,
      origin: "Rio Vermelho", destination: "Pelourinho",
      passengerName: "Patrícia M.", passengerRating: 4.8,
      price: 19.6, paymentMethod: "pix",
    }),
    // Há 5 dias — R$ 35,20
    completedRide(now, {
      id: "dev-ride-5d-1",
      dayOffset: 5, startHour: 12, startMinute: 10, durationMinutes: 48,
      origin: "Itapuã", destination: "Aeroporto",
      passengerName: "Rafael T.", passengerRating: 5.0,
      price: 35.2, paymentMethod: "cartao",
    }),
    // Há 8 dias — R$ 21,00 (fora da janela de 7 dias; entra no total e,
    // conforme o calendário, no mês)
    completedRide(now, {
      id: "dev-ride-8d-1",
      dayOffset: 8, startHour: 15, startMinute: 30, durationMinutes: 18,
      origin: "Ondina", destination: "Barra",
      passengerName: "Juliana A.", passengerRating: 4.9,
      price: 21.0, paymentMethod: "pix",
    }),
  ];

  // Corrida cancelada pelo passageiro há 2 dias (histórico, sem ganho).
  const cancelledStart = at(2, 16, 40, now);
  const cancelledEnd = new Date(cancelledStart.getTime() + 6 * 60_000);
  rides.push({
    id: "dev-ride-cancelada-1",
    status: "cancelled_by_passenger",
    type: "viagem",
    ride_mode: "ride",
    origin: "Pituba",
    destination: "Rio Vermelho",
    passenger: { name: "Marcos V.", rating: 4.6 },
    final_price: null,
    price: 20.0,
    suggested_price: null,
    payment_method: "pix",
    created_at: cancelledStart.toISOString(),
    updated_at: cancelledEnd.toISOString(),
  });

  // Corrida em andamento agora (aceita pelo motorista dev).
  const activeStart = new Date(now.getTime() - 25 * 60_000);
  rides.push({
    id: "dev-ride-ativa-1",
    status: "in_progress",
    type: "viagem",
    ride_mode: "ride",
    origin: "Nordeste de Amaralina",
    destination: "Shopping da Bahia",
    passenger: { name: "Lucas P.", rating: 4.8 },
    final_price: null,
    price: 26.4,
    suggested_price: null,
    payment_method: "pix",
    created_at: activeStart.toISOString(),
    updated_at: now.toISOString(),
  });

  return rides;
}

/**
 * Pending offer in the exact shape `useDriverDashboardBase` builds from
 * MobilityOfferService results (exclusive pre-accept offer).
 */
export function buildDevDriverOffers(now: Date = new Date()): DevDriverRide[] {
  const offeredAt = new Date(now.getTime() - 2 * 60_000);
  return [
    {
      id: "dev-offer-1",
      status: "driver_assigned",
      type: "viagem",
      ride_mode: "ride",
      origin: "Nordeste de Amaralina",
      destination: "Rio Vermelho",
      passenger: { name: "Passageiro", rating: 5 },
      final_price: null,
      price: null,
      suggested_price: 23.9,
      payment_method: "pix",
      created_at: offeredAt.toISOString(),
      updated_at: offeredAt.toISOString(),
    },
  ];
}

/**
 * Earning rows for DriverEarningsReadService / WeeklyEarningsChart, derived
 * from the same fixture rides so the weekly chart sums match the history.
 */
export function buildDevDriverEarningRows(
  sinceIso?: string,
  now: Date = new Date(),
): DriverEarningReadRow[] {
  return buildDevDriverRides(now)
    .filter((ride) => ride.status === "completed" && ride.completed_at)
    .filter((ride) => !sinceIso || (ride.completed_at as string) >= sinceIso)
    .map((ride) => ({
      created_at: ride.created_at,
      completed_at: ride.completed_at ?? null,
      updated_at: ride.updated_at,
      final_price: ride.final_price,
      actual_fare: null,
    }));
}
