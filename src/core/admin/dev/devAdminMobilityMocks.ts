import { QUERYABLE_OPEN_RIDE_STATUSES } from "@/core/mobility/core/RideLifecycleStatus";
import type { AdminDriverPresenceRow } from "@/core/admin/services/AdminDriverPresenceReadService";
import type {
  RawActiveDriver,
  RawActiveRide,
  RawDriverProfile,
} from "@/core/admin/services/MobilityAdminQueryService";
import type {
  AdminMobilityRealtimeMetricRide,
  AdminMobilityRealtimeOpenRide,
} from "@/core/admin/services/AdminMobilityRealtimeRideReadService";
import type {
  AdminMobilityRealtimeDriverMetricRow,
  AdminMobilityRealtimeOnlineDriverRow,
} from "@/core/admin/services/AdminMobilityRealtimeDriverReadService";
import type { AdminMobilityAnalyticsRide } from "@/core/admin/services/AdminMobilityAnalyticsReadService";
import type {
  AdminMobilityAnalyticsDriverDirectoryRow,
  AdminMobilityAnalyticsDriverMetricRow,
} from "@/core/admin/services/AdminMobilityAnalyticsDriverReadService";
import type {
  AdminMotoboyDelivery,
  AdminMotoboyStatsRow,
} from "@/core/admin/services/AdminMotoboyReadService";
import type { DriverModerationRow } from "@/core/admin/services/AdminDriverModerationService";
import type {
  VerificationReviewItem,
  VerificationStats,
} from "@/core/verification/types";
import type {
  ReportSeverity,
  ReportStatus,
  ReportType,
  RideReport,
} from "@/core/mobility/services/RideReportsService";
import type { ProfileSummary } from "@/core/profiles/views/ProfileSummary";
import {
  DEV_BYPASS_ADMIN_PROFILE_ID,
  DEV_BYPASS_DRIVER_PROFILE_ID,
  DEV_BYPASS_MOTOBOY_PROFILE_ID,
  DEV_BYPASS_PASSENGER_PROFILE_ID,
  DEV_BYPASS_USER_ID,
} from "@/core/session/dev/devAuthBypass";

/**
 * DEV-ONLY example fixtures for the ADMIN side of mobility (onda-pc-1,
 * frente dev-admin-mobilidade — the fourth showcase, after driver, motoboy
 * and passenger).
 *
 * These fixtures are returned INSTEAD of Supabase calls only while the dev
 * auth bypass gate is active (`isDevAuthBypassEnabled`), from the admin
 * read services' dev branches. Outside the gate, nothing in this module is
 * ever read.
 *
 * ONE canonical universe: the admin sees the ride_requests table from
 * above, so this module holds a single set of ride rows — the union of the
 * events the other showcases already show, with the same ids, timestamps
 * and fares:
 *  - Mariana's 8 rides (`devPassengerMocks`, ids `dev-pax-*`): her search
 *    (`dev-pax-buscando-1`, searching now) and her active ride
 *    (`dev-pax-ativa-1`, Carlos already accepted and arriving) are the
 *    open passenger rides; the other 6 are her history.
 *  - Carlos's other 9 dashboard rides (`devDriverMocks`, ids `dev-ride-*`):
 *    8 completed + 1 cancelled by the passenger. His in-progress card
 *    (Lucas P.) and his pending offer are NOT separate rows here: the
 *    offer IS `dev-pax-ativa-1` (one ride_requests row, already accepted
 *    in the canonical timeline), and the in-progress card is that area's
 *    own dashboard projection.
 *  - The motoboy's 17 deliveries (`devMotoboyMocks`, ids `dev-del-*` /
 *    `dev-offer-del-*`): 14 completed, 1 in delivery now, 2 open offers.
 *
 * Consistency rule (same as the other packages): every number an admin
 * page displays is COMPUTED by the page/service composition from these
 * rows, and the open set is derived here by filtering with the canonical
 * `QUERYABLE_OPEN_RIDE_STATUSES` — so the counts close by construction:
 *  - ride rows: 34 (17 rides + 17 deliveries)
 *  - open now: 5 (searching x3, driver_arriving x1, in_delivery x1)
 *    -> MobilityAdminQueryService.countOpenRideRequests() = 5
 *  - completed: 27 (13 rides + 14 deliveries), completed value R$ 478,35
 *    (rides R$ 291,85 + deliveries R$ 186,50)
 *  - cancelled: 2 (both by the passenger)
 *  - drivers in the directory: 5 (4 verified, 1 pending verification)
 * All people, plates and values are invented showcase data — never real.
 * No phone numbers (deliberate, same rule as the other packages).
 */

export const DEV_ADMIN_DRIVER_ROBERTO_ID =
  "00000000-0000-4000-8000-000000000101";
export const DEV_ADMIN_DRIVER_JULIANA_ID =
  "00000000-0000-4000-8000-000000000102";
export const DEV_ADMIN_DRIVER_MARCOS_ID =
  "00000000-0000-4000-8000-000000000103";
/** Verification-only persona: a driver candidate whose documents were rejected. */
export const DEV_ADMIN_CANDIDATE_DIEGO_ID =
  "00000000-0000-4000-8000-000000000104";
/** Invented requester profile carried by the delivery rows (ride_requests.passenger_profile_id is NOT NULL). */
export const DEV_ADMIN_DELIVERY_REQUESTER_ID =
  "00000000-0000-4000-8000-000000000200";

/** The motoboy persona's name — his own showcase never needed one (his pages key on the driver record); the admin directory does. */
export const DEV_ADMIN_MOTOBOY_NAME = "Felipe Rocha";

const PASSENGER_PROFILE_IDS: Record<string, string> = {
  "carlos-eduardo": "00000000-0000-4000-8000-000000000201",
  "fernanda-lima": "00000000-0000-4000-8000-000000000202",
  "joao-pedro": "00000000-0000-4000-8000-000000000203",
  "aline-rocha": "00000000-0000-4000-8000-000000000204",
  "bruno-costa": "00000000-0000-4000-8000-000000000205",
  "patricia-melo": "00000000-0000-4000-8000-000000000206",
  "rafael-torres": "00000000-0000-4000-8000-000000000207",
  "juliana-alves": "00000000-0000-4000-8000-000000000208",
  "marcos-vieira": "00000000-0000-4000-8000-000000000209",
};

/** Every profile id the admin fixtures can name (drivers, passenger, requester, history passengers). */
export const DEV_ADMIN_FIXTURE_PROFILE_IDS: ReadonlySet<string> = new Set([
  DEV_BYPASS_DRIVER_PROFILE_ID,
  DEV_BYPASS_MOTOBOY_PROFILE_ID,
  DEV_BYPASS_PASSENGER_PROFILE_ID,
  DEV_ADMIN_DRIVER_ROBERTO_ID,
  DEV_ADMIN_DRIVER_JULIANA_ID,
  DEV_ADMIN_DRIVER_MARCOS_ID,
  DEV_ADMIN_DELIVERY_REQUESTER_ID,
  ...Object.values(PASSENGER_PROFILE_IDS),
]);

export function isDevAdminFixtureProfileId(profileId: string): boolean {
  return DEV_ADMIN_FIXTURE_PROFILE_IDS.has(profileId);
}

/* ------------------------------------------------------------------ */
/* Canonical ride rows                                                 */
/* ------------------------------------------------------------------ */

export interface DevAdminRideRow {
  id: string;
  status: string;
  ride_mode: "ride" | "motoboy";
  passenger_profile_id: string;
  driver_profile_id: string | null;
  origin: string;
  destination: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  cancelled_at: string | null;
  final_price: number | null;
  actual_fare: number | null;
  suggested_price: number | null;
  driver_assigned_at: string | null;
  driver_accepted_at: string | null;
  source_type: string | null;
  source_id: string | null;
  recipient_name: string | null;
  package_size: string | null;
  pickup_location_id: string | null;
  delivery_notes: string | null;
  failed_delivery_reason: string | null;
}

function at(dayOffset: number, hour: number, minute: number, base: Date): Date {
  const date = new Date(base);
  date.setDate(date.getDate() - dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date;
}

function minutesAgo(minutes: number, base: Date): Date {
  return new Date(base.getTime() - minutes * 60_000);
}

type RideSpec = Partial<DevAdminRideRow> &
  Pick<DevAdminRideRow, "id" | "status" | "ride_mode" | "origin" | "destination" | "created_at">;

function row(spec: RideSpec): DevAdminRideRow {
  return {
    passenger_profile_id: DEV_BYPASS_PASSENGER_PROFILE_ID,
    driver_profile_id: null,
    updated_at: spec.created_at,
    completed_at: null,
    cancelled_at: null,
    final_price: null,
    actual_fare: null,
    suggested_price: null,
    driver_assigned_at: null,
    driver_accepted_at: null,
    source_type: spec.ride_mode === "motoboy" ? "gastronomy" : "passenger",
    source_id: null,
    recipient_name: null,
    package_size: null,
    pickup_location_id: null,
    delivery_notes: null,
    failed_delivery_reason: null,
    ...spec,
  };
}

export function buildDevAdminRideRows(now: Date = new Date()): DevAdminRideRow[] {
  const rows: DevAdminRideRow[] = [
    /* ---- Mariana's rides (the passenger showcase's canonical rows) ---- */
    row({
      id: "dev-pax-buscando-1",
      status: "searching_driver",
      ride_mode: "ride",
      origin: "Nordeste de Amaralina",
      destination: "Barra",
      suggested_price: 21.5,
      created_at: minutesAgo(2, now).toISOString(),
      updated_at: minutesAgo(2, now).toISOString(),
    }),
    row({
      id: "dev-pax-ativa-1",
      status: "driver_arriving",
      ride_mode: "ride",
      driver_profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      origin: "Nordeste de Amaralina",
      destination: "Rio Vermelho",
      suggested_price: 23.9,
      created_at: minutesAgo(12, now).toISOString(),
      updated_at: minutesAgo(1, now).toISOString(),
      driver_assigned_at: minutesAgo(10, now).toISOString(),
      driver_accepted_at: minutesAgo(8, now).toISOString(),
    }),
    row({
      id: "dev-pax-hoje-1",
      status: "completed",
      ride_mode: "ride",
      driver_profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      origin: "Nordeste de Amaralina",
      destination: "Rio Vermelho",
      suggested_price: 18.5,
      final_price: 18.5,
      created_at: at(0, 8, 12, now).toISOString(),
      updated_at: at(0, 8, 34, now).toISOString(),
      completed_at: at(0, 8, 34, now).toISOString(),
      driver_assigned_at: at(0, 8, 13, now).toISOString(),
      driver_accepted_at: at(0, 8, 14, now).toISOString(),
    }),
    row({
      id: "dev-pax-ontem-1",
      status: "completed",
      ride_mode: "ride",
      driver_profile_id: DEV_ADMIN_DRIVER_ROBERTO_ID,
      origin: "Rio Vermelho",
      destination: "Pelourinho",
      suggested_price: 19.6,
      final_price: 19.6,
      created_at: at(1, 18, 20, now).toISOString(),
      updated_at: at(1, 18, 44, now).toISOString(),
      completed_at: at(1, 18, 44, now).toISOString(),
      driver_assigned_at: at(1, 18, 22, now).toISOString(),
      driver_accepted_at: at(1, 18, 23, now).toISOString(),
    }),
    row({
      id: "dev-pax-ontem-2",
      status: "completed",
      ride_mode: "ride",
      driver_profile_id: DEV_ADMIN_DRIVER_JULIANA_ID,
      origin: "Canela",
      destination: "Campo Grande",
      suggested_price: 14.3,
      final_price: 14.3,
      created_at: at(1, 9, 5, now).toISOString(),
      updated_at: at(1, 9, 26, now).toISOString(),
      completed_at: at(1, 9, 26, now).toISOString(),
      driver_assigned_at: at(1, 9, 7, now).toISOString(),
      driver_accepted_at: at(1, 9, 8, now).toISOString(),
    }),
    row({
      id: "dev-pax-cancelada-1",
      status: "cancelled_by_passenger",
      ride_mode: "ride",
      origin: "Pituba",
      destination: "Rio Vermelho",
      suggested_price: 20.0,
      created_at: at(2, 16, 40, now).toISOString(),
      updated_at: at(2, 16, 46, now).toISOString(),
      cancelled_at: at(2, 16, 46, now).toISOString(),
    }),
    row({
      id: "dev-pax-3d-1",
      status: "completed",
      ride_mode: "ride",
      driver_profile_id: DEV_ADMIN_DRIVER_MARCOS_ID,
      origin: "Graça",
      destination: "Vitória",
      suggested_price: 15.8,
      final_price: 15.8,
      created_at: at(3, 19, 10, now).toISOString(),
      updated_at: at(3, 19, 31, now).toISOString(),
      completed_at: at(3, 19, 31, now).toISOString(),
      driver_assigned_at: at(3, 19, 12, now).toISOString(),
      driver_accepted_at: at(3, 19, 13, now).toISOString(),
    }),
    row({
      id: "dev-pax-5d-1",
      status: "completed",
      ride_mode: "ride",
      driver_profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      origin: "Stella Maris",
      destination: "Itapuã",
      suggested_price: 24.8,
      final_price: 24.8,
      created_at: at(5, 15, 40, now).toISOString(),
      updated_at: at(5, 16, 12, now).toISOString(),
      completed_at: at(5, 16, 12, now).toISOString(),
      driver_assigned_at: at(5, 15, 42, now).toISOString(),
      driver_accepted_at: at(5, 15, 43, now).toISOString(),
    }),
    /* ---- Carlos's other rides (the driver showcase's history) ---- */
    row({
      id: "dev-ride-hoje-2",
      status: "completed",
      ride_mode: "ride",
      passenger_profile_id: PASSENGER_PROFILE_IDS["carlos-eduardo"],
      driver_profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      origin: "Pituba",
      destination: "Itaigara",
      suggested_price: 24.0,
      final_price: 24.0,
      created_at: at(0, 10, 5, now).toISOString(),
      updated_at: at(0, 10, 41, now).toISOString(),
      completed_at: at(0, 10, 41, now).toISOString(),
      driver_assigned_at: at(0, 10, 7, now).toISOString(),
      driver_accepted_at: at(0, 10, 9, now).toISOString(),
    }),
    row({
      id: "dev-ride-hoje-3",
      status: "completed",
      ride_mode: "ride",
      passenger_profile_id: PASSENGER_PROFILE_IDS["fernanda-lima"],
      driver_profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      origin: "Barra",
      destination: "Ondina",
      suggested_price: 31.75,
      final_price: 31.75,
      created_at: at(0, 13, 20, now).toISOString(),
      updated_at: at(0, 13, 52, now).toISOString(),
      completed_at: at(0, 13, 52, now).toISOString(),
      driver_assigned_at: at(0, 13, 21, now).toISOString(),
      driver_accepted_at: at(0, 13, 23, now).toISOString(),
    }),
    row({
      id: "dev-ride-ontem-1",
      status: "completed",
      ride_mode: "ride",
      passenger_profile_id: PASSENGER_PROFILE_IDS["joao-pedro"],
      driver_profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      origin: "Federação",
      destination: "Brotas",
      suggested_price: 22.4,
      final_price: 22.4,
      created_at: at(1, 9, 15, now).toISOString(),
      updated_at: at(1, 9, 42, now).toISOString(),
      completed_at: at(1, 9, 42, now).toISOString(),
      driver_assigned_at: at(1, 9, 17, now).toISOString(),
      driver_accepted_at: at(1, 9, 18, now).toISOString(),
    }),
    row({
      id: "dev-ride-ontem-2",
      status: "completed",
      ride_mode: "ride",
      passenger_profile_id: PASSENGER_PROFILE_IDS["aline-rocha"],
      driver_profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      origin: "Amaralina",
      destination: "Costa Azul",
      suggested_price: 16.9,
      final_price: 16.9,
      created_at: at(1, 17, 48, now).toISOString(),
      updated_at: at(1, 18, 7, now).toISOString(),
      completed_at: at(1, 18, 7, now).toISOString(),
      driver_assigned_at: at(1, 17, 49, now).toISOString(),
      driver_accepted_at: at(1, 17, 50, now).toISOString(),
    }),
    row({
      id: "dev-ride-3d-1",
      status: "completed",
      ride_mode: "ride",
      passenger_profile_id: PASSENGER_PROFILE_IDS["bruno-costa"],
      driver_profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      origin: "Imbuí",
      destination: "Paralela",
      suggested_price: 28.0,
      final_price: 28.0,
      created_at: at(3, 8, 2, now).toISOString(),
      updated_at: at(3, 8, 43, now).toISOString(),
      completed_at: at(3, 8, 43, now).toISOString(),
      driver_assigned_at: at(3, 8, 5, now).toISOString(),
      driver_accepted_at: at(3, 8, 7, now).toISOString(),
    }),
    row({
      id: "dev-ride-3d-2",
      status: "completed",
      ride_mode: "ride",
      passenger_profile_id: PASSENGER_PROFILE_IDS["patricia-melo"],
      driver_profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      origin: "Rio Vermelho",
      destination: "Pelourinho",
      suggested_price: 19.6,
      final_price: 19.6,
      created_at: at(3, 19, 26, now).toISOString(),
      updated_at: at(3, 19, 50, now).toISOString(),
      completed_at: at(3, 19, 50, now).toISOString(),
      driver_assigned_at: at(3, 19, 27, now).toISOString(),
      driver_accepted_at: at(3, 19, 28, now).toISOString(),
    }),
    row({
      id: "dev-ride-5d-1",
      status: "completed",
      ride_mode: "ride",
      passenger_profile_id: PASSENGER_PROFILE_IDS["rafael-torres"],
      driver_profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      origin: "Itapuã",
      destination: "Aeroporto",
      suggested_price: 35.2,
      final_price: 35.2,
      created_at: at(5, 12, 10, now).toISOString(),
      updated_at: at(5, 12, 58, now).toISOString(),
      completed_at: at(5, 12, 58, now).toISOString(),
      driver_assigned_at: at(5, 12, 12, now).toISOString(),
      driver_accepted_at: at(5, 12, 14, now).toISOString(),
    }),
    row({
      id: "dev-ride-8d-1",
      status: "completed",
      ride_mode: "ride",
      passenger_profile_id: PASSENGER_PROFILE_IDS["juliana-alves"],
      driver_profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      origin: "Ondina",
      destination: "Barra",
      suggested_price: 21.0,
      final_price: 21.0,
      created_at: at(8, 15, 30, now).toISOString(),
      updated_at: at(8, 15, 48, now).toISOString(),
      completed_at: at(8, 15, 48, now).toISOString(),
      driver_assigned_at: at(8, 15, 31, now).toISOString(),
      driver_accepted_at: at(8, 15, 33, now).toISOString(),
    }),
    row({
      id: "dev-ride-cancelada-1",
      status: "cancelled_by_passenger",
      ride_mode: "ride",
      passenger_profile_id: PASSENGER_PROFILE_IDS["marcos-vieira"],
      origin: "Pituba",
      destination: "Rio Vermelho",
      suggested_price: 20.0,
      created_at: at(2, 16, 40, now).toISOString(),
      updated_at: at(2, 16, 46, now).toISOString(),
      cancelled_at: at(2, 16, 46, now).toISOString(),
    }),
  ];

  /* ---- The motoboy's deliveries (the motoboy showcase's rows) ---- */
  const delivery = (
    spec: Omit<RideSpec, "created_at" | "updated_at" | "completed_at" | "cancelled_at"> & {
      dayOffset: number;
      startHour: number;
      startMinute: number;
      durationMinutes: number;
    },
  ): DevAdminRideRow => {
    const { dayOffset, startHour, startMinute, durationMinutes, ...rest } = spec;
    const start = at(dayOffset, startHour, startMinute, now);
    const end = new Date(start.getTime() + durationMinutes * 60_000);
    return row({
      ...rest,
      ride_mode: "motoboy",
      passenger_profile_id: DEV_ADMIN_DELIVERY_REQUESTER_ID,
      driver_profile_id: DEV_BYPASS_MOTOBOY_PROFILE_ID,
      created_at: start.toISOString(),
      updated_at: end.toISOString(),
      completed_at: end.toISOString(),
    });
  };

  rows.push(
    delivery({ id: "dev-del-hoje-1", status: "completed", ride_mode: "motoboy", origin: "Pizzaria Sabor da Barra (Barra)", destination: "Ondina", recipient_name: "Marcos T.", package_size: "medium", pickup_location_id: "dev-pickup-pizzaria-barra", suggested_price: 12.0, final_price: 12.0, dayOffset: 0, startHour: 9, startMinute: 5, durationMinutes: 33 }),
    delivery({ id: "dev-del-hoje-2", status: "completed", ride_mode: "motoboy", origin: "Farmácia Vida Nova (Pituba)", destination: "Itaigara", recipient_name: "Dona Cleusa", package_size: "small", pickup_location_id: "dev-pickup-farmacia-pituba", suggested_price: 14.5, final_price: 14.5, dayOffset: 0, startHour: 10, startMinute: 40, durationMinutes: 35 }),
    delivery({ id: "dev-del-hoje-3", status: "completed", ride_mode: "motoboy", origin: "Açaí do Porto (Rio Vermelho)", destination: "Nordeste de Amaralina", recipient_name: "Jéssica A.", package_size: "small", pickup_location_id: "dev-pickup-acai-riovermelho", suggested_price: 11.0, final_price: 11.0, dayOffset: 0, startHour: 12, startMinute: 20, durationMinutes: 32 }),
    delivery({ id: "dev-del-hoje-4", status: "completed", ride_mode: "motoboy", origin: "Mercado Bom Preço (Amaralina)", destination: "Costa Azul", recipient_name: "Seu Antônio", package_size: "large", pickup_location_id: "dev-pickup-mercado-amaralina", suggested_price: 16.75, final_price: 16.75, dayOffset: 0, startHour: 14, startMinute: 10, durationMinutes: 37 }),
    delivery({ id: "dev-del-ontem-1", status: "completed", ride_mode: "motoboy", origin: "Lanchonete Pão Dourado (Brotas)", destination: "Federação", recipient_name: "Roberta F.", package_size: "small", pickup_location_id: "dev-pickup-lanchonete-brotas", suggested_price: 13.25, final_price: 13.25, dayOffset: 1, startHour: 11, startMinute: 15, durationMinutes: 29 }),
    delivery({ id: "dev-del-ontem-2", status: "completed", ride_mode: "motoboy", origin: "Pizzaria Sabor da Barra (Barra)", destination: "Graça", recipient_name: "Paulo H.", package_size: "medium", pickup_location_id: "dev-pickup-pizzaria-barra", suggested_price: 10.5, final_price: 10.5, dayOffset: 1, startHour: 15, startMinute: 30, durationMinutes: 26 }),
    delivery({ id: "dev-del-ontem-3", status: "completed", ride_mode: "motoboy", origin: "Doceria Doce Mel (Pituba)", destination: "Caminho das Árvores", recipient_name: "Camila R.", package_size: "small", pickup_location_id: "dev-pickup-doceria-pituba", suggested_price: 15.0, final_price: 15.0, dayOffset: 1, startHour: 18, startMinute: 45, durationMinutes: 31 }),
    delivery({ id: "dev-del-3d-1", status: "completed", ride_mode: "motoboy", origin: "Farmácia Vida Nova (Pituba)", destination: "Imbuí", recipient_name: "Fernanda M.", package_size: "medium", pickup_location_id: "dev-pickup-farmacia-pituba", suggested_price: 12.75, final_price: 12.75, dayOffset: 3, startHour: 9, startMinute: 50, durationMinutes: 34 }),
    delivery({ id: "dev-del-3d-2", status: "completed", ride_mode: "motoboy", origin: "Restaurante Tempero Baiano (Pelourinho)", destination: "Santo Antônio Além do Carmo", recipient_name: "Igor S.", package_size: "small", pickup_location_id: "dev-pickup-restaurante-pelourinho", suggested_price: 14.0, final_price: 14.0, dayOffset: 3, startHour: 13, startMinute: 5, durationMinutes: 39 }),
    delivery({ id: "dev-del-3d-3", status: "completed", ride_mode: "motoboy", origin: "Padaria Trigo Real (Rio Vermelho)", destination: "Amaralina", recipient_name: "Dona Marta", package_size: "small", pickup_location_id: "dev-pickup-padaria-riovermelho", suggested_price: 11.5, final_price: 11.5, dayOffset: 3, startHour: 17, startMinute: 20, durationMinutes: 24 }),
    delivery({ id: "dev-del-5d-1", status: "completed", ride_mode: "motoboy", origin: "Mercado Bom Preço (Amaralina)", destination: "Boca do Rio", recipient_name: "Renato L.", package_size: "large", pickup_location_id: "dev-pickup-mercado-amaralina", suggested_price: 13.0, final_price: 13.0, dayOffset: 5, startHour: 10, startMinute: 25, durationMinutes: 36 }),
    delivery({ id: "dev-del-5d-2", status: "completed", ride_mode: "motoboy", origin: "Açaí do Porto (Rio Vermelho)", destination: "Itapuã", recipient_name: "Bianca T.", package_size: "medium", pickup_location_id: "dev-pickup-acai-riovermelho", suggested_price: 15.5, final_price: 15.5, dayOffset: 5, startHour: 19, startMinute: 40, durationMinutes: 44 }),
    delivery({ id: "dev-del-8d-1", status: "completed", ride_mode: "motoboy", origin: "Lanchonete Pão Dourado (Brotas)", destination: "Engenho Velho de Brotas", recipient_name: "Diego A.", package_size: "small", pickup_location_id: "dev-pickup-lanchonete-brotas", suggested_price: 12.5, final_price: 12.5, dayOffset: 8, startHour: 12, startMinute: 15, durationMinutes: 28 }),
    delivery({ id: "dev-del-8d-2", status: "completed", ride_mode: "motoboy", origin: "Doceria Doce Mel (Pituba)", destination: "Paralela", recipient_name: "Larissa P.", package_size: "medium", pickup_location_id: "dev-pickup-doceria-pituba", suggested_price: 14.25, final_price: 14.25, dayOffset: 8, startHour: 16, startMinute: 50, durationMinutes: 33 }),
    /* Em andamento agora: coletada, em rota para a destinatária. */
    row({
      id: "dev-del-ativa-1",
      status: "in_delivery",
      ride_mode: "motoboy",
      passenger_profile_id: DEV_ADMIN_DELIVERY_REQUESTER_ID,
      driver_profile_id: DEV_BYPASS_MOTOBOY_PROFILE_ID,
      origin: "Pizzaria Sabor da Barra (Barra)",
      destination: "Ondina",
      recipient_name: "Beatriz C.",
      package_size: "medium",
      pickup_location_id: "dev-pickup-pizzaria-barra",
      delivery_notes: "Interfonar ao chegar — Bloco B",
      suggested_price: 13.75,
      created_at: minutesAgo(32, now).toISOString(),
      updated_at: now.toISOString(),
      driver_assigned_at: minutesAgo(30, now).toISOString(),
      driver_accepted_at: minutesAgo(28, now).toISOString(),
    }),
    /* Ofertas abertas no quadro (sem motoboy ainda). */
    row({
      id: "dev-offer-del-1",
      status: "searching_driver",
      ride_mode: "motoboy",
      passenger_profile_id: DEV_ADMIN_DELIVERY_REQUESTER_ID,
      origin: "Açaí do Porto (Rio Vermelho)",
      destination: "Nordeste de Amaralina",
      package_size: "small",
      pickup_location_id: "dev-pickup-acai-riovermelho",
      suggested_price: 12.9,
      created_at: minutesAgo(3, now).toISOString(),
      updated_at: minutesAgo(3, now).toISOString(),
    }),
    row({
      id: "dev-offer-del-2",
      status: "searching_driver",
      ride_mode: "motoboy",
      passenger_profile_id: DEV_ADMIN_DELIVERY_REQUESTER_ID,
      origin: "Mercado Bom Preço (Amaralina)",
      destination: "Pituba",
      package_size: "medium",
      pickup_location_id: "dev-pickup-mercado-amaralina",
      suggested_price: 15.4,
      created_at: minutesAgo(7, now).toISOString(),
      updated_at: minutesAgo(7, now).toISOString(),
    }),
  );

  return rows;
}

/** Open rows under the canonical queryable set — the same cut the services apply. */
export function buildDevAdminOpenRideRows(
  now: Date = new Date(),
): DevAdminRideRow[] {
  return buildDevAdminRideRows(now).filter((ride) =>
    QUERYABLE_OPEN_RIDE_STATUSES.includes(ride.status),
  );
}

export function countDevAdminOpenRideRequests(now: Date = new Date()): number {
  return buildDevAdminOpenRideRows(now).length;
}

/* ------------------------------------------------------------------ */
/* Drivers (driver_data universe)                                      */
/* ------------------------------------------------------------------ */

export interface DevAdminDriverRow {
  profile_id: string;
  user_id: string;
  name: string;
  rating: number;
  total_rides: number;
  is_verified: boolean;
  can_do_rides: boolean;
  can_do_delivery: boolean;
  vehicle_model: string;
  vehicle_plate: string;
  vehicle_year: number;
  vehicle_color: string;
  license_number: string;
  license_category: string;
  license_state: string;
  /** Days from today until the CNH expiry, computed at load like the area fixtures. */
  license_expiry_days: number;
  neighborhood: string;
  city: string;
  created_at: string;
  updated_at: string;
}

export function buildDevAdminDriverRows(): DevAdminDriverRow[] {
  return [
    {
      profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      user_id: DEV_BYPASS_USER_ID,
      name: "Carlos Menezes",
      rating: 4.9,
      total_rides: 1284,
      is_verified: true,
      can_do_rides: true,
      can_do_delivery: false,
      vehicle_model: "Fiat Cronos 1.3",
      vehicle_plate: "BRA2E19",
      vehicle_year: 2022,
      vehicle_color: "Prata",
      license_number: "DEV-CNH-00000000000",
      license_category: "B",
      license_state: "BA",
      license_expiry_days: 860,
      neighborhood: "Nordeste de Amaralina",
      city: "Salvador",
      created_at: "2026-01-06T12:00:00.000Z",
      updated_at: "2026-01-06T12:00:00.000Z",
    },
    {
      profile_id: DEV_BYPASS_MOTOBOY_PROFILE_ID,
      user_id: DEV_BYPASS_USER_ID,
      name: DEV_ADMIN_MOTOBOY_NAME,
      rating: 4.8,
      total_rides: 862,
      is_verified: true,
      can_do_rides: false,
      can_do_delivery: true,
      vehicle_model: "Honda CG 160 Titan",
      vehicle_plate: "PLQ8D31",
      vehicle_year: 2023,
      vehicle_color: "Vermelha",
      license_number: "DEV-CNH-00000000001",
      license_category: "AB",
      license_state: "BA",
      license_expiry_days: 520,
      neighborhood: "Nordeste de Amaralina",
      city: "Salvador",
      created_at: "2026-01-06T12:00:00.000Z",
      updated_at: "2026-01-06T12:00:00.000Z",
    },
    {
      profile_id: DEV_ADMIN_DRIVER_ROBERTO_ID,
      user_id: "00000000-0000-4000-8000-000000000011",
      name: "Roberto Almeida",
      rating: 4.8,
      total_rides: 342,
      is_verified: true,
      can_do_rides: true,
      can_do_delivery: false,
      vehicle_model: "VW Gol 1.0",
      vehicle_plate: "QPL4F27",
      vehicle_year: 2021,
      vehicle_color: "Branco",
      license_number: "DEV-CNH-00000000101",
      license_category: "B",
      license_state: "BA",
      license_expiry_days: 640,
      neighborhood: "Rio Vermelho",
      city: "Salvador",
      created_at: "2026-02-11T12:00:00.000Z",
      updated_at: "2026-02-11T12:00:00.000Z",
    },
    {
      profile_id: DEV_ADMIN_DRIVER_JULIANA_ID,
      user_id: "00000000-0000-4000-8000-000000000012",
      name: "Juliana Prado",
      rating: 5.0,
      total_rides: 518,
      is_verified: true,
      can_do_rides: true,
      can_do_delivery: true,
      vehicle_model: "Hyundai HB20",
      vehicle_plate: "RTX2B48",
      vehicle_year: 2023,
      vehicle_color: "Preto",
      license_number: "DEV-CNH-00000000102",
      license_category: "AB",
      license_state: "BA",
      license_expiry_days: 730,
      neighborhood: "Canela",
      city: "Salvador",
      created_at: "2026-03-02T12:00:00.000Z",
      updated_at: "2026-03-02T12:00:00.000Z",
    },
    {
      profile_id: DEV_ADMIN_DRIVER_MARCOS_ID,
      user_id: "00000000-0000-4000-8000-000000000013",
      name: "Marcos Teixeira",
      rating: 4.7,
      total_rides: 287,
      is_verified: false,
      can_do_rides: true,
      can_do_delivery: false,
      vehicle_model: "Chevrolet Onix",
      vehicle_plate: "PQN7D13",
      vehicle_year: 2020,
      vehicle_color: "Cinza",
      license_number: "DEV-CNH-00000000103",
      license_category: "B",
      license_state: "BA",
      license_expiry_days: 410,
      neighborhood: "Graça",
      city: "Salvador",
      created_at: "2026-04-18T12:00:00.000Z",
      updated_at: "2026-04-18T12:00:00.000Z",
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Projections per read service                                        */
/* ------------------------------------------------------------------ */

export function buildDevAdminDriversRaw(): RawDriverProfile[] {
  return buildDevAdminDriverRows().map((driver, index) => ({
    id: `dev-driver-data-${index + 1}`,
    profile_id: driver.profile_id,
    user_id: driver.user_id,
    rating: driver.rating,
    total_rides: driver.total_rides,
    is_verified: driver.is_verified,
  }));
}

export function buildDevAdminRideStatsRows(): {
  status: string;
  final_price: number | null;
  actual_fare: number | null;
}[] {
  return buildDevAdminRideRows().map((ride) => ({
    status: ride.status,
    final_price: ride.final_price,
    actual_fare: ride.actual_fare,
  }));
}

/**
 * Ratings the drivers received on Mariana's completed rides (the
 * `rating` recorded on the passenger fixtures; yesterday's Roberto ride
 * was left unrated by her, so it has no row): 5, 5, 4, 5 -> average 4,75.
 */
export function buildDevAdminRideRatings(): { rating: number }[] {
  return [{ rating: 5 }, { rating: 5 }, { rating: 4 }, { rating: 5 }];
}

export function buildDevAdminActiveRidesForMap(
  now: Date = new Date(),
): RawActiveRide[] {
  return buildDevAdminOpenRideRows(now).map((ride) => ({
    id: ride.id,
    status: ride.status,
    ride_mode: ride.ride_mode,
    driver_profile_id: ride.driver_profile_id,
    passenger_profile_id: ride.passenger_profile_id,
    updated_at: ride.updated_at,
    created_at: ride.created_at,
  }));
}

export function buildDevAdminPresenceRows(
  now: Date = new Date(),
): AdminDriverPresenceRow[] {
  const rides = buildDevAdminRideRows(now);
  const lastRideUpdate = (profileId: string): string | null =>
    rides
      .filter((ride) => ride.driver_profile_id === profileId)
      .map((ride) => ride.updated_at)
      .sort()
      .slice(-1)[0] ?? null;

  return [
    {
      profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      is_online: true,
      is_available: true,
      // Same fixed point the passenger package's public track shows for
      // Carlos on his way to Mariana (between Nordeste and Rio Vermelho).
      current_lat: -13.0012,
      current_lng: -38.4805,
      last_location_update: minutesAgo(4, now).toISOString(),
      last_seen_at: minutesAgo(4, now).toISOString(),
      active_ride_id: "dev-pax-ativa-1",
      active_ride_mode: "ride",
    },
    {
      profile_id: DEV_BYPASS_MOTOBOY_PROFILE_ID,
      is_online: true,
      is_available: true,
      current_lat: -13.0055,
      current_lng: -38.505,
      last_location_update: minutesAgo(7, now).toISOString(),
      last_seen_at: minutesAgo(7, now).toISOString(),
      active_ride_id: "dev-del-ativa-1",
      active_ride_mode: "motoboy",
    },
    ...buildDevAdminDriverRows()
      .filter(
        (driver) =>
          driver.profile_id !== DEV_BYPASS_DRIVER_PROFILE_ID &&
          driver.profile_id !== DEV_BYPASS_MOTOBOY_PROFILE_ID,
      )
      .map((driver) => ({
        profile_id: driver.profile_id,
        is_online: false,
        is_available: false,
        current_lat: null,
        current_lng: null,
        last_location_update: lastRideUpdate(driver.profile_id),
        last_seen_at: lastRideUpdate(driver.profile_id),
        active_ride_id: null,
        active_ride_mode: null,
      })),
  ];
}

export function buildDevAdminActiveDriversForMap(
  now: Date = new Date(),
): RawActiveDriver[] {
  const capabilities = new Map(
    buildDevAdminDriverRows().map((driver) => [
      driver.profile_id,
      driver.can_do_delivery,
    ]),
  );
  return buildDevAdminPresenceRows(now)
    .filter((presence) => presence.is_online)
    .map((presence) => ({
      profile_id: presence.profile_id,
      is_online: presence.is_online,
      is_available: presence.is_available,
      can_do_delivery: Boolean(capabilities.get(presence.profile_id)),
      last_location_update: presence.last_location_update,
      current_location:
        presence.current_lat !== null && presence.current_lng !== null
          ? { lat: presence.current_lat, lng: presence.current_lng }
          : null,
    }));
}

export function buildDevAdminRealtimeMetricRides(
  now: Date = new Date(),
): AdminMobilityRealtimeMetricRide[] {
  return buildDevAdminRideRows(now).map((ride) => ({
    status: ride.status,
    created_at: ride.created_at,
    updated_at: ride.updated_at,
    completed_at: ride.completed_at,
    cancelled_at: ride.cancelled_at,
    final_price: ride.final_price,
    actual_fare: ride.actual_fare,
    driver_assigned_at: ride.driver_assigned_at,
    driver_accepted_at: ride.driver_accepted_at,
  }));
}

export function buildDevAdminRealtimeOpenRides(
  now: Date = new Date(),
): AdminMobilityRealtimeOpenRide[] {
  return buildDevAdminOpenRideRows(now).map((ride) => ({
    id: ride.id,
    status: ride.status,
    passenger_profile_id: ride.passenger_profile_id,
    driver_profile_id: ride.driver_profile_id,
    origin: ride.origin,
    destination: ride.destination,
    created_at: ride.created_at,
    final_price: ride.final_price,
    suggested_price: ride.suggested_price,
  }));
}

export function buildDevAdminRealtimeDriverMetricRows(): AdminMobilityRealtimeDriverMetricRow[] {
  return buildDevAdminDriverRows().map((driver) => ({
    rating: driver.rating,
    is_verified: driver.is_verified,
  }));
}

export function buildDevAdminOnlineDriverDirectory(
  profileIds: readonly string[],
): AdminMobilityRealtimeOnlineDriverRow[] {
  const wanted = new Set(profileIds);
  return buildDevAdminDriverRows()
    .filter((driver) => wanted.has(driver.profile_id))
    .map((driver) => ({
      profile_id: driver.profile_id,
      name: driver.name,
      avatar_url: null,
      rating: driver.rating,
      total_rides: driver.total_rides,
      vehicle_model: driver.vehicle_model,
      vehicle_plate: driver.vehicle_plate,
    }));
}

export function buildDevAdminAnalyticsWindowRides(
  startIso: string,
  now: Date = new Date(),
): AdminMobilityAnalyticsRide[] {
  // Same OR-window the real read applies: created OR resolved in window.
  return buildDevAdminRideRows(now)
    .filter(
      (ride) =>
        ride.created_at >= startIso ||
        (ride.completed_at !== null && ride.completed_at >= startIso) ||
        (ride.cancelled_at !== null && ride.cancelled_at >= startIso) ||
        ride.updated_at >= startIso,
    )
    .map((ride) => ({
      status: ride.status,
      created_at: ride.created_at,
      updated_at: ride.updated_at,
      completed_at: ride.completed_at,
      cancelled_at: ride.cancelled_at,
      final_price: ride.final_price,
      actual_fare: ride.actual_fare,
      driver_profile_id: ride.driver_profile_id,
    }));
}

export function buildDevAdminAnalyticsDriverMetricRows(): AdminMobilityAnalyticsDriverMetricRow[] {
  return buildDevAdminDriverRows().map((driver) => ({
    id: driver.profile_id,
    is_verified: driver.is_verified,
  }));
}

export function buildDevAdminAnalyticsDriverDirectory(
  profileIds: readonly string[],
): AdminMobilityAnalyticsDriverDirectoryRow[] {
  const wanted = new Set(profileIds);
  return buildDevAdminDriverRows()
    .filter((driver) => wanted.has(driver.profile_id))
    .map((driver) => ({
      id: driver.profile_id,
      name: driver.name,
      profile: { name: driver.name, avatar_url: null },
    }));
}

/** Rows in the exact mapped shape `getDriverProfiles` (MobilityServiceDriverQueries) returns. */
export function buildDevAdminDriverProfiles(now: Date = new Date()): unknown[] {
  return buildDevAdminDriverRows().map((driver) => ({
    profile_id: driver.profile_id,
    name: driver.name,
    avatar_url: null,
    neighborhood: driver.neighborhood,
    city: driver.city,
    rating: driver.rating,
    total_rides: driver.total_rides,
    is_verified: driver.is_verified,
    created_at: driver.created_at,
    updated_at: driver.updated_at,
    license_number: driver.license_number,
    license_category: driver.license_category,
    license_expiry: new Date(
      now.getTime() + driver.license_expiry_days * 86_400_000,
    )
      .toISOString()
      .slice(0, 10),
    license_state: driver.license_state,
    vehicle_model: driver.vehicle_model,
    vehicle_color: driver.vehicle_color,
    vehicle_plate: driver.vehicle_plate,
    vehicle_year: driver.vehicle_year,
  }));
}

export function buildDevAdminDeliveries(filters: {
  status?: string;
  sourceType?: string;
  limit?: number;
}): AdminMotoboyDelivery[] {
  return buildDevAdminRideRows()
    .filter((ride) => ride.ride_mode === "motoboy")
    .filter(
      (ride) => !filters.status || filters.status === "all" || ride.status === filters.status,
    )
    .filter(
      (ride) =>
        !filters.sourceType ||
        filters.sourceType === "all" ||
        ride.source_type === filters.sourceType,
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, filters.limit ?? 200)
    .map((ride) => ({
      id: ride.id,
      status: ride.status,
      source_type: ride.source_type,
      source_id: ride.source_id,
      recipient_name: ride.recipient_name,
      package_size: ride.package_size,
      suggested_price: ride.suggested_price,
      created_at: ride.created_at,
      updated_at: ride.updated_at,
      driver_profile_id: ride.driver_profile_id,
      pickup_location_id: ride.pickup_location_id as string,
      delivery_notes: ride.delivery_notes,
      failed_delivery_reason: ride.failed_delivery_reason,
    }));
}

/**
 * The delivered counters read status "delivered" specifically; the
 * canonical fixture deliveries already advanced to "completed" (the
 * state machine's terminal delivery state), so these close at 0 exactly
 * as the real count would over the same rows.
 */
export function countDevAdminDeliveredBySource(
  sourceType: string,
  sourceId: string,
): number {
  return buildDevAdminRideRows().filter(
    (ride) =>
      ride.ride_mode === "motoboy" &&
      ride.status === "delivered" &&
      ride.source_type === sourceType &&
      ride.source_id === sourceId,
  ).length;
}

export function countDevAdminDeliveredTotal(): number {
  return buildDevAdminRideRows().filter(
    (ride) => ride.ride_mode === "motoboy" && ride.status === "delivered",
  ).length;
}

export function buildDevAdminDeliveryStatsRows(): AdminMotoboyStatsRow[] {
  return buildDevAdminRideRows()
    .filter((ride) => ride.ride_mode === "motoboy")
    .map((ride) => ({
      status: ride.status,
      created_at: ride.created_at,
      driver_profile_id: ride.driver_profile_id,
    }));
}

export function buildDevAdminMobilityStats(now: Date = new Date()): {
  total_drivers: number;
  total_rides: number;
} {
  return {
    total_drivers: buildDevAdminDriverRows().length,
    total_rides: buildDevAdminRideRows(now).length,
  };
}

/* ------------------------------------------------------------------ */
/* Profile summaries (names for the admin compositions)                */
/* ------------------------------------------------------------------ */

const DEV_ADMIN_PROFILE_SUMMARIES: Record<string, ProfileSummary> = {
  [DEV_BYPASS_DRIVER_PROFILE_ID]: {
    id: DEV_BYPASS_DRIVER_PROFILE_ID,
    displayName: "Carlos Menezes",
    avatarUrl: null,
    verified: true,
  },
  [DEV_BYPASS_MOTOBOY_PROFILE_ID]: {
    id: DEV_BYPASS_MOTOBOY_PROFILE_ID,
    displayName: DEV_ADMIN_MOTOBOY_NAME,
    avatarUrl: null,
    verified: true,
  },
  [DEV_BYPASS_PASSENGER_PROFILE_ID]: {
    id: DEV_BYPASS_PASSENGER_PROFILE_ID,
    displayName: "Mariana Duarte",
    avatarUrl: null,
    verified: true,
  },
  [DEV_ADMIN_DRIVER_ROBERTO_ID]: {
    id: DEV_ADMIN_DRIVER_ROBERTO_ID,
    displayName: "Roberto Almeida",
    avatarUrl: null,
    verified: true,
  },
  [DEV_ADMIN_DRIVER_JULIANA_ID]: {
    id: DEV_ADMIN_DRIVER_JULIANA_ID,
    displayName: "Juliana Prado",
    avatarUrl: null,
    verified: true,
  },
  [DEV_ADMIN_DRIVER_MARCOS_ID]: {
    id: DEV_ADMIN_DRIVER_MARCOS_ID,
    displayName: "Marcos Teixeira",
    avatarUrl: null,
    verified: false,
  },
  [DEV_ADMIN_DELIVERY_REQUESTER_ID]: {
    id: DEV_ADMIN_DELIVERY_REQUESTER_ID,
    displayName: "Loja parceira (DEV)",
    avatarUrl: null,
    verified: true,
  },
  [PASSENGER_PROFILE_IDS["carlos-eduardo"]]: {
    id: PASSENGER_PROFILE_IDS["carlos-eduardo"],
    displayName: "Carlos Eduardo Mota",
    avatarUrl: null,
    verified: true,
  },
  [PASSENGER_PROFILE_IDS["fernanda-lima"]]: {
    id: PASSENGER_PROFILE_IDS["fernanda-lima"],
    displayName: "Fernanda Lima",
    avatarUrl: null,
    verified: true,
  },
  [PASSENGER_PROFILE_IDS["joao-pedro"]]: {
    id: PASSENGER_PROFILE_IDS["joao-pedro"],
    displayName: "João Pedro Santos",
    avatarUrl: null,
    verified: true,
  },
  [PASSENGER_PROFILE_IDS["aline-rocha"]]: {
    id: PASSENGER_PROFILE_IDS["aline-rocha"],
    displayName: "Aline Rocha",
    avatarUrl: null,
    verified: true,
  },
  [PASSENGER_PROFILE_IDS["bruno-costa"]]: {
    id: PASSENGER_PROFILE_IDS["bruno-costa"],
    displayName: "Bruno Costa",
    avatarUrl: null,
    verified: true,
  },
  [PASSENGER_PROFILE_IDS["patricia-melo"]]: {
    id: PASSENGER_PROFILE_IDS["patricia-melo"],
    displayName: "Patrícia Melo",
    avatarUrl: null,
    verified: true,
  },
  [PASSENGER_PROFILE_IDS["rafael-torres"]]: {
    id: PASSENGER_PROFILE_IDS["rafael-torres"],
    displayName: "Rafael Torres",
    avatarUrl: null,
    verified: true,
  },
  [PASSENGER_PROFILE_IDS["juliana-alves"]]: {
    id: PASSENGER_PROFILE_IDS["juliana-alves"],
    displayName: "Juliana Alves",
    avatarUrl: null,
    verified: true,
  },
  [PASSENGER_PROFILE_IDS["marcos-vieira"]]: {
    id: PASSENGER_PROFILE_IDS["marcos-vieira"],
    displayName: "Marcos Vieira",
    avatarUrl: null,
    verified: true,
  },
};

/** Fixture summaries for the requested ids (unknown ids are left to the real read). */
export function buildDevAdminProfileSummaries(
  ids: readonly string[],
): ProfileSummary[] {
  return ids
    .map((id) => DEV_ADMIN_PROFILE_SUMMARIES[id])
    .filter((summary): summary is ProfileSummary => Boolean(summary));
}

/* ------------------------------------------------------------------ */
/* Moderation rows (AdminMotoristasPage)                               */
/* ------------------------------------------------------------------ */

export function buildDevAdminModerationRows(
  profileIds: readonly string[],
): Map<string, DriverModerationRow> {
  const verifiedAt = new Date(
    Date.now() - 45 * 86_400_000,
  ).toISOString();
  const rows = new Map<string, DriverModerationRow>();

  for (const driver of buildDevAdminDriverRows()) {
    if (!profileIds.includes(driver.profile_id)) continue;
    rows.set(driver.profile_id, {
      id: driver.profile_id,
      // Marcos is the pending case: his verification review item (below)
      // is still waiting, which is also why driver_data.is_verified=false.
      verification_status:
        driver.profile_id === DEV_ADMIN_DRIVER_MARCOS_ID
          ? "pending"
          : "verified",
      verification_rejection_reason: null,
      is_suspended: false,
      suspended_at: null,
      suspended_until: null,
      suspension_reason: null,
      updated_at:
        driver.profile_id === DEV_ADMIN_DRIVER_MARCOS_ID
          ? driver.updated_at
          : verifiedAt,
    });
  }

  return rows;
}

/** The 5 driver profile ids of the directory (moderation/lifecycle branches key on these). */
export const DEV_ADMIN_FIXTURE_DRIVER_IDS: ReadonlySet<string> = new Set(
  buildDevAdminDriverRows().map((driver) => driver.profile_id),
);

/**
 * Lifecycle metrics per driver, computed from the canonical rows with the
 * same counting rules as AdminDriverLifecycleMetricsService.load
 * (assigned = rows naming the driver; driver-cancelled counted apart;
 * suspensions come from moderation events — none in the fixtures).
 */
export function buildDevAdminLifecycleMetrics(
  profileIds: readonly string[],
  now: Date = new Date(),
): Map<
  string,
  {
    assignedRideCount: number;
    driverCancelledRideCount: number;
    driverCancellationRate: number;
    suspensionCount: number;
  }
> {
  const metrics = new Map(
    [...new Set(profileIds.filter(Boolean))].map((profileId) => [
      profileId,
      {
        assignedRideCount: 0,
        driverCancelledRideCount: 0,
        driverCancellationRate: 0,
        suspensionCount: 0,
      },
    ]),
  );

  for (const ride of buildDevAdminRideRows(now)) {
    if (!ride.driver_profile_id) continue;
    const current = metrics.get(ride.driver_profile_id);
    if (!current) continue;
    current.assignedRideCount += 1;
    if (ride.status === "cancelled_by_driver") {
      current.driverCancelledRideCount += 1;
    }
  }

  for (const current of metrics.values()) {
    current.driverCancellationRate =
      current.assignedRideCount > 0
        ? (current.driverCancelledRideCount / current.assignedRideCount) * 100
        : 0;
  }

  return metrics;
}

/* ------------------------------------------------------------------ */
/* Verification queue (AdminVerificacoes)                              */
/* ------------------------------------------------------------------ */

export function buildDevAdminVerificationItems(
  now: Date = new Date(),
): VerificationReviewItem[] {
  const daysAgo = (days: number, hour: number, minute: number) =>
    at(days, hour, minute, now).toISOString();
  const reviewedBy = DEV_BYPASS_ADMIN_PROFILE_ID;

  return [
    {
      id: "dev-verification-marcos",
      profile_id: DEV_ADMIN_DRIVER_MARCOS_ID,
      verification_type: "document",
      status: "pending",
      document_url: null,
      document_type: "cnh",
      notes: "CNH e documento do veículo enviados pelo motorista.",
      review_reason: null,
      submitted_at: daysAgo(1, 9, 24),
      reviewed_at: null,
      reviewed_by: null,
      created_at: daysAgo(1, 9, 24),
      updated_at: daysAgo(1, 9, 24),
      display_name: "Marcos Teixeira",
      avatar_url: null,
    },
    {
      id: "dev-verification-carlos",
      profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      verification_type: "document",
      status: "approved",
      document_url: null,
      document_type: "cnh",
      notes: "Documentos conferidos na abertura da conta.",
      review_reason: null,
      submitted_at: daysAgo(46, 10, 5),
      reviewed_at: daysAgo(45, 11, 30),
      reviewed_by: reviewedBy,
      created_at: daysAgo(46, 10, 5),
      updated_at: daysAgo(45, 11, 30),
      display_name: "Carlos Menezes",
      avatar_url: null,
    },
    {
      id: "dev-verification-felipe",
      profile_id: DEV_BYPASS_MOTOBOY_PROFILE_ID,
      verification_type: "document",
      status: "approved",
      document_url: null,
      document_type: "cnh",
      notes: "Documentos conferidos na abertura da conta.",
      review_reason: null,
      submitted_at: daysAgo(46, 14, 40),
      reviewed_at: daysAgo(45, 9, 15),
      reviewed_by: reviewedBy,
      created_at: daysAgo(46, 14, 40),
      updated_at: daysAgo(45, 9, 15),
      display_name: DEV_ADMIN_MOTOBOY_NAME,
      avatar_url: null,
    },
    {
      id: "dev-verification-diego",
      profile_id: DEV_ADMIN_CANDIDATE_DIEGO_ID,
      verification_type: "document",
      status: "rejected",
      document_url: null,
      document_type: "cnh",
      notes: "Cadastro de candidato a motorista.",
      review_reason: "Foto da CNH ilegível — envie uma nova imagem.",
      submitted_at: daysAgo(6, 16, 2),
      reviewed_at: daysAgo(5, 10, 48),
      reviewed_by: reviewedBy,
      created_at: daysAgo(6, 16, 2),
      updated_at: daysAgo(5, 10, 48),
      display_name: "Diego Santos",
      avatar_url: null,
    },
  ];
}

export function buildDevAdminVerificationStats(
  now: Date = new Date(),
): VerificationStats {
  const items = buildDevAdminVerificationItems(now);
  const count = (status: VerificationReviewItem["status"]) =>
    items.filter((item) => item.status === status).length;
  return {
    total: items.length,
    pending: count("pending"),
    approved: count("approved"),
    rejected: count("rejected"),
    revoked: count("revoked"),
  };
}

/* ------------------------------------------------------------------ */
/* Ride reports (AdminReportsPassageiros)                              */
/* ------------------------------------------------------------------ */

export function buildDevAdminRideReports(now: Date = new Date()): RideReport[] {
  return [
    {
      id: "dev-report-1",
      ride_id: "dev-pax-ontem-1",
      reporter_profile_id: DEV_BYPASS_PASSENGER_PROFILE_ID,
      reporter_type: "passenger",
      report_type: "driver_behavior",
      severity: "medium",
      status: "pending",
      title: "Motorista demorou a chegar ao ponto de embarque",
      description:
        "O motorista aceitou a corrida e levou cerca de 15 minutos para chegar ao ponto combinado no Rio Vermelho.",
      reported_at: at(1, 19, 5, now).toISOString(),
      created_at: at(1, 19, 5, now).toISOString(),
      updated_at: at(1, 19, 5, now).toISOString(),
    },
    {
      id: "dev-report-2",
      ride_id: "dev-del-ontem-2",
      reporter_profile_id: DEV_BYPASS_MOTOBOY_PROFILE_ID,
      reporter_type: "driver",
      report_type: "route_issue",
      severity: "low",
      status: "under_review",
      title: "Numeração do endereço de entrega divergente",
      description:
        "O número exibido no pedido não correspondia ao endereço da Graça; a entrega foi concluída após contato com a loja.",
      reported_at: at(1, 16, 20, now).toISOString(),
      reviewed_by: DEV_BYPASS_ADMIN_PROFILE_ID,
      reviewed_at: at(1, 17, 2, now).toISOString(),
      created_at: at(1, 16, 20, now).toISOString(),
      updated_at: at(1, 17, 2, now).toISOString(),
    },
    {
      id: "dev-report-3",
      ride_id: "dev-ride-cancelada-1",
      reporter_profile_id: DEV_BYPASS_DRIVER_PROFILE_ID,
      reporter_type: "driver",
      report_type: "cancellation_abuse",
      severity: "low",
      status: "resolved",
      title: "Passageiro cancelou após o início do deslocamento",
      description:
        "Aceitei a corrida na Pituba e já estava a caminho quando o passageiro cancelou, sem custo registrado.",
      reported_at: at(2, 17, 10, now).toISOString(),
      reviewed_by: DEV_BYPASS_ADMIN_PROFILE_ID,
      reviewed_at: at(1, 9, 0, now).toISOString(),
      resolution_notes: "Exemplo encerrado sem penalidade para as partes.",
      created_at: at(2, 17, 10, now).toISOString(),
      updated_at: at(1, 9, 0, now).toISOString(),
    },
  ];
}

export function filterDevAdminRideReports(
  filters?: {
    status?: ReportStatus;
    severity?: ReportSeverity;
    reportType?: ReportType;
    reporterProfileId?: string;
    rideId?: string;
    limit?: number;
    offset?: number;
  },
  now: Date = new Date(),
): RideReport[] {
  const reports = buildDevAdminRideReports(now)
    .filter((report) => !filters?.status || report.status === filters.status)
    .filter((report) => !filters?.severity || report.severity === filters.severity)
    .filter((report) => !filters?.reportType || report.report_type === filters.reportType)
    .filter(
      (report) =>
        !filters?.reporterProfileId ||
        report.reporter_profile_id === filters.reporterProfileId,
    )
    .filter((report) => !filters?.rideId || report.ride_id === filters.rideId)
    .sort((a, b) => b.reported_at.localeCompare(a.reported_at));

  const offset = filters?.offset ?? 0;
  const limit = filters?.limit;
  return reports.slice(offset, limit !== undefined ? offset + limit : undefined);
}

export function buildDevAdminReportStats(now: Date = new Date()): {
  total: number;
  pending: number;
  underReview: number;
  resolved: number;
  dismissed: number;
  bySeverity: Record<ReportSeverity, number>;
  byType: Record<ReportType, number>;
} {
  const reports = buildDevAdminRideReports(now);
  const countBy = <K extends string>(key: (report: RideReport) => K): Record<K, number> =>
    reports.reduce(
      (acc, report) => {
        const value = key(report);
        acc[value] = (acc[value] ?? 0) + 1;
        return acc;
      },
      {} as Record<K, number>,
    );

  const severities = countBy((report) => report.severity);
  const types = countBy((report) => report.report_type);
  const emptySeverities: Record<ReportSeverity, number> = {
    low: 0,
    medium: 0,
    high: 0,
    critical: 0,
  };
  const emptyTypes: Record<ReportType, number> = {
    safety_concern: 0,
    driver_behavior: 0,
    passenger_behavior: 0,
    route_issue: 0,
    payment_issue: 0,
    vehicle_condition: 0,
    cancellation_abuse: 0,
    fraud_suspicion: 0,
    other: 0,
  };

  return {
    total: reports.length,
    pending: reports.filter((report) => report.status === "pending").length,
    underReview: reports.filter((report) => report.status === "under_review").length,
    resolved: reports.filter((report) => report.status === "resolved").length,
    dismissed: reports.filter((report) => report.status === "dismissed").length,
    bySeverity: { ...emptySeverities, ...severities },
    byType: { ...emptyTypes, ...types },
  };
}
