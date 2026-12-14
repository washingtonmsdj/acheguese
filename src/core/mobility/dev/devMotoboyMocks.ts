import type { DriverDataRecord } from "@/core/mobility/types/DriverDataRecord";
import type { DriverEarningReadRow } from "@/core/mobility/services/DriverEarningsReadService";
import { DEV_BYPASS_MOTOBOY_PROFILE_ID } from "@/core/session/dev/devAuthBypass";

/**
 * DEV-ONLY example fixtures for the motoboy (delivery) area
 * (onda-pc-1, frente dev-bypass-motoboy — parity package of devDriverMocks).
 *
 * These fixtures are returned INSTEAD of Supabase calls only while the dev
 * auth bypass gate is active (`isDevAuthBypassEnabled`) AND the current
 * route belongs to the motoboy subtree (`resolveDevBypassArea`). Outside
 * the gate, nothing in this module is ever read.
 *
 * Consistency rule (same as the driver fixtures): the dashboard earnings
 * (today / week / month / total) are COMPUTED by `useDriverDashboardBase`
 * from the deliveries list, and the weekly chart is computed from the
 * earning rows — which are derived here from the same deliveries. So the
 * displayed totals always equal the sum of the delivery history by
 * construction:
 *  - today:      R$ 12,00 + R$ 14,50 + R$ 11,00 + R$ 16,75 = R$ 54,25
 *  - last 7 days: today + R$ 38,75 (ontem) + R$ 38,25 (-3d) + R$ 28,50 (-5d)
 *                                                             = R$ 159,75
 *  - total:      week + R$ 26,75 (-8d)                     = R$ 186,50
 * All people, businesses, plates and values are invented showcase data —
 * never real. No phone numbers are included on purpose: an invented phone
 * could belong to a real person, and the delivery card renders fine
 * without one.
 *
 * Deliberate asymmetry vs the driver fixtures: there is NO failed/cancelled
 * delivery entry. `failed_delivery` is not a final state in the canonical
 * RideStateMachine, so a "history" failed delivery would be classified as
 * an open, driver-owned ride and would pollute the active-deliveries list
 * with an action-less card. The driver's cancelled ride works there only
 * because `cancelled_by_passenger` IS a final state.
 */

export const DEV_MOTOBOY_DATA: DriverDataRecord = {
  profile_id: DEV_BYPASS_MOTOBOY_PROFILE_ID,
  is_online: true,
  is_available: true,
  is_verified: true,
  background_check_status: "approved",
  // Same note as devDriverMocks: in production this comes from
  // driver_availability via `withCanonicalAvailability`; under the dev
  // gate the fixture is the source — fresh at module load (~7 minutes
  // ago) so the availability page's GPS tile renders a real timestamp.
  last_location_update: new Date(Date.now() - 7 * 60_000).toISOString(),
  is_suspended: false,
  license_number: "DEV-CNH-00000000001",
  // Same completion as the driver fixture (onda-pc-1, frente
  // dev-cadastro): production records carry the CNH expiry and the
  // documents-verified timestamp, and the Cadastro page renders the
  // expiry — computed at module load so it never ages into an expired
  // license in the showcase.
  license_expiry: new Date(Date.now() + 520 * 86_400_000)
    .toISOString()
    .slice(0, 10),
  documents_verified_at: new Date(
    Date.now() - 45 * 86_400_000,
  ).toISOString(),
  vehicle_model: "Honda CG 160 Titan",
  vehicle_plate: "PLQ8D31",
  vehicle_year: 2023,
  vehicle_color: "Vermelha",
  rating: 4.8,
  total_rides: 862,
  total_rides_completed: 831,
  total_rides_cancelled: 31,
  acceptance_rate: 97,
  cancellation_rate: 3,
  can_do_rides: false,
  can_do_delivery: true,
};

/** Delivery shape consumed by the driver dashboard (mirrors the hook's MobilityRide). */
export interface DevMotoboyDelivery {
  id: string;
  status: string;
  type: string;
  ride_mode: string;
  origin: string;
  destination: string;
  recipient_name?: string;
  delivery_notes?: string;
  package_description?: string;
  package_size?: string;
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

function completedDelivery(
  base: Date,
  spec: {
    id: string;
    dayOffset: number;
    startHour: number;
    startMinute: number;
    durationMinutes: number;
    origin: string;
    destination: string;
    recipientName: string;
    packageDescription: string;
    packageSize: "small" | "medium" | "large";
    price: number;
    paymentMethod: string;
  },
): DevMotoboyDelivery {
  const start = at(spec.dayOffset, spec.startHour, spec.startMinute, base);
  const end = new Date(start.getTime() + spec.durationMinutes * 60_000);
  return {
    id: spec.id,
    status: "completed",
    type: "entrega",
    ride_mode: "motoboy",
    origin: spec.origin,
    destination: spec.destination,
    recipient_name: spec.recipientName,
    package_description: spec.packageDescription,
    package_size: spec.packageSize,
    final_price: spec.price,
    price: spec.price,
    suggested_price: null,
    payment_method: spec.paymentMethod,
    created_at: start.toISOString(),
    updated_at: end.toISOString(),
    completed_at: end.toISOString(),
  };
}

export function buildDevMotoboyDeliveries(
  now: Date = new Date(),
): DevMotoboyDelivery[] {
  const deliveries: DevMotoboyDelivery[] = [
    // Hoje — soma R$ 54,25
    completedDelivery(now, {
      id: "dev-del-hoje-1",
      dayOffset: 0, startHour: 9, startMinute: 5, durationMinutes: 33,
      origin: "Pizzaria Sabor da Barra (Barra)", destination: "Ondina",
      recipientName: "Marcos T.",
      packageDescription: "Pizza grande + refrigerante 2L", packageSize: "medium",
      price: 12.0, paymentMethod: "pix",
    }),
    completedDelivery(now, {
      id: "dev-del-hoje-2",
      dayOffset: 0, startHour: 10, startMinute: 40, durationMinutes: 35,
      origin: "Farmácia Vida Nova (Pituba)", destination: "Itaigara",
      recipientName: "Dona Cleusa",
      packageDescription: "Medicamentos (sacola lacrada)", packageSize: "small",
      price: 14.5, paymentMethod: "cartao",
    }),
    completedDelivery(now, {
      id: "dev-del-hoje-3",
      dayOffset: 0, startHour: 12, startMinute: 20, durationMinutes: 32,
      origin: "Açaí do Porto (Rio Vermelho)", destination: "Nordeste de Amaralina",
      recipientName: "Jéssica A.",
      packageDescription: "2 açaís 500ml + acompanhamentos", packageSize: "small",
      price: 11.0, paymentMethod: "pix",
    }),
    completedDelivery(now, {
      id: "dev-del-hoje-4",
      dayOffset: 0, startHour: 14, startMinute: 10, durationMinutes: 37,
      origin: "Mercado Bom Preço (Amaralina)", destination: "Costa Azul",
      recipientName: "Seu Antônio",
      packageDescription: "Compras da semana (2 sacolas)", packageSize: "large",
      price: 16.75, paymentMethod: "dinheiro",
    }),
    // Ontem — soma R$ 38,75
    completedDelivery(now, {
      id: "dev-del-ontem-1",
      dayOffset: 1, startHour: 11, startMinute: 15, durationMinutes: 29,
      origin: "Lanchonete Pão Dourado (Brotas)", destination: "Federação",
      recipientName: "Roberta F.",
      packageDescription: "6 salgados + suco 1L", packageSize: "small",
      price: 13.25, paymentMethod: "pix",
    }),
    completedDelivery(now, {
      id: "dev-del-ontem-2",
      dayOffset: 1, startHour: 15, startMinute: 30, durationMinutes: 26,
      origin: "Pizzaria Sabor da Barra (Barra)", destination: "Graça",
      recipientName: "Paulo H.",
      packageDescription: "Pizza média calabresa", packageSize: "medium",
      price: 10.5, paymentMethod: "dinheiro",
    }),
    completedDelivery(now, {
      id: "dev-del-ontem-3",
      dayOffset: 1, startHour: 18, startMinute: 45, durationMinutes: 31,
      origin: "Doceria Doce Mel (Pituba)", destination: "Caminho das Árvores",
      recipientName: "Camila R.",
      packageDescription: "Bolo de pote (4 un.)", packageSize: "small",
      price: 15.0, paymentMethod: "cartao",
    }),
    // Há 3 dias — soma R$ 38,25
    completedDelivery(now, {
      id: "dev-del-3d-1",
      dayOffset: 3, startHour: 9, startMinute: 50, durationMinutes: 34,
      origin: "Farmácia Vida Nova (Pituba)", destination: "Imbuí",
      recipientName: "Fernanda M.",
      packageDescription: "Fraldas + lenços (pacote)", packageSize: "medium",
      price: 12.75, paymentMethod: "pix",
    }),
    completedDelivery(now, {
      id: "dev-del-3d-2",
      dayOffset: 3, startHour: 13, startMinute: 5, durationMinutes: 39,
      origin: "Restaurante Tempero Baiano (Pelourinho)", destination: "Santo Antônio Além do Carmo",
      recipientName: "Igor S.",
      packageDescription: "Marmita executiva (2 un.)", packageSize: "small",
      price: 14.0, paymentMethod: "pix",
    }),
    completedDelivery(now, {
      id: "dev-del-3d-3",
      dayOffset: 3, startHour: 17, startMinute: 20, durationMinutes: 24,
      origin: "Padaria Trigo Real (Rio Vermelho)", destination: "Amaralina",
      recipientName: "Dona Marta",
      packageDescription: "Pães e frios (encomenda)", packageSize: "small",
      price: 11.5, paymentMethod: "dinheiro",
    }),
    // Há 5 dias — soma R$ 28,50
    completedDelivery(now, {
      id: "dev-del-5d-1",
      dayOffset: 5, startHour: 10, startMinute: 25, durationMinutes: 36,
      origin: "Mercado Bom Preço (Amaralina)", destination: "Boca do Rio",
      recipientName: "Renato L.",
      packageDescription: "Feira pequena (3 sacolas)", packageSize: "large",
      price: 13.0, paymentMethod: "cartao",
    }),
    completedDelivery(now, {
      id: "dev-del-5d-2",
      dayOffset: 5, startHour: 19, startMinute: 40, durationMinutes: 44,
      origin: "Açaí do Porto (Rio Vermelho)", destination: "Itapuã",
      recipientName: "Bianca T.",
      packageDescription: "Açaí 1L + granola e leite ninho", packageSize: "medium",
      price: 15.5, paymentMethod: "pix",
    }),
    // Há 8 dias — soma R$ 26,75 (fora da janela de 7 dias; entra no total e,
    // conforme o calendário, no mês)
    completedDelivery(now, {
      id: "dev-del-8d-1",
      dayOffset: 8, startHour: 12, startMinute: 15, durationMinutes: 28,
      origin: "Lanchonete Pão Dourado (Brotas)", destination: "Engenho Velho de Brotas",
      recipientName: "Diego A.",
      packageDescription: "Almoço (marmita + suco)", packageSize: "small",
      price: 12.5, paymentMethod: "pix",
    }),
    completedDelivery(now, {
      id: "dev-del-8d-2",
      dayOffset: 8, startHour: 16, startMinute: 50, durationMinutes: 33,
      origin: "Doceria Doce Mel (Pituba)", destination: "Paralela",
      recipientName: "Larissa P.",
      packageDescription: "Torta de limão (inteira)", packageSize: "medium",
      price: 14.25, paymentMethod: "cartao",
    }),
  ];

  // Entrega em andamento agora (coletada, em rota para o destinatário).
  const activeStart = new Date(now.getTime() - 32 * 60_000);
  deliveries.push({
    id: "dev-del-ativa-1",
    status: "in_delivery",
    type: "entrega",
    ride_mode: "motoboy",
    origin: "Pizzaria Sabor da Barra (Barra)",
    destination: "Ondina",
    recipient_name: "Beatriz C.",
    delivery_notes: "Interfonar ao chegar — Bloco B",
    package_description: "2 pizzas médias + borda recheada",
    package_size: "medium",
    final_price: null,
    price: 13.75,
    suggested_price: null,
    payment_method: "pix",
    created_at: activeStart.toISOString(),
    updated_at: now.toISOString(),
  });

  return deliveries;
}

/**
 * Pending board offers in the exact shape `useDriverDashboardBase` builds
 * from MobilityOfferService.getOpenBoardOffers results (open marketplace
 * offers, pre-accept).
 */
export function buildDevMotoboyOffers(
  now: Date = new Date(),
): DevMotoboyDelivery[] {
  const firstOfferAt = new Date(now.getTime() - 3 * 60_000);
  const secondOfferAt = new Date(now.getTime() - 7 * 60_000);
  return [
    {
      id: "dev-offer-del-1",
      status: "searching_driver",
      type: "entrega",
      ride_mode: "motoboy",
      origin: "Açaí do Porto (Rio Vermelho)",
      destination: "Nordeste de Amaralina",
      origin_lat: null,
      origin_lng: null,
      destination_lat: null,
      destination_lng: null,
      package_description: "2 açaís 500ml + granola",
      package_size: "small",
      final_price: null,
      price: null,
      suggested_price: 12.9,
      payment_method: "pix",
      created_at: firstOfferAt.toISOString(),
      updated_at: firstOfferAt.toISOString(),
    },
    {
      id: "dev-offer-del-2",
      status: "searching_driver",
      type: "entrega",
      ride_mode: "motoboy",
      origin: "Mercado Bom Preço (Amaralina)",
      destination: "Pituba",
      origin_lat: null,
      origin_lng: null,
      destination_lat: null,
      destination_lng: null,
      package_description: "Sacola de compras (frágil)",
      package_size: "medium",
      final_price: null,
      price: null,
      suggested_price: 15.4,
      payment_method: "dinheiro",
      created_at: secondOfferAt.toISOString(),
      updated_at: secondOfferAt.toISOString(),
    },
  ];
}

/**
 * Earning rows for DriverEarningsReadService / WeeklyEarningsChart, derived
 * from the same fixture deliveries so the weekly chart sums match the
 * history totals.
 */
export function buildDevMotoboyEarningRows(
  sinceIso?: string,
  now: Date = new Date(),
): DriverEarningReadRow[] {
  return buildDevMotoboyDeliveries(now)
    .filter((delivery) => delivery.status === "completed" && delivery.completed_at)
    .filter((delivery) => !sinceIso || (delivery.completed_at as string) >= sinceIso)
    .map((delivery) => ({
      created_at: delivery.created_at,
      completed_at: delivery.completed_at ?? null,
      updated_at: delivery.updated_at,
      final_price: delivery.final_price,
      actual_fare: null,
    }));
}
