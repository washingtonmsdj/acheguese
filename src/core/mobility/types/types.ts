/**
 * Core mobility contracts shared by rides, drivers and delivery integrations.
 */

import type { RideState } from "../core/RideStateMachine";

/**
 * Runtime ride status contract.
 *
 * Canonical states come directly from the state-machine SSOT. The remaining
 * literals are read-compatibility aliases that can still exist while legacy
 * rows are reconciled and must never become a second lifecycle authority.
 */
export type RideRequestStatus =
  | RideState
  | "pending"
  | "driver_on_the_way"
  | "driver_arrived"
  | "passenger_on_board"
  | "cancelled";

export interface DriverProfile {
  id: string;
  user_id: string;
  vehicle_type: string;
  license_plate: string;
  vehicle_model: string;
  vehicle_year: number;
  vehicle_color: string;
  is_verified: boolean;
  rating: number;
  total_trips: number;
  created_at: string;
  updated_at: string;
}

export interface LocationTracking {
  id: string;
  driver_profile_id: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  speed?: number;
  heading?: number;
  ride_id?: string;
  created_at: string;
}

export interface RideRequest {
  id: string;
  passenger_profile_id: string;
  driver_profile_id?: string;
  source_id?: string | null;
  source_type?: "passenger" | "business" | "gastronomy" | "service" | null;
  ride_mode?: "ride" | "motoboy" | null;
  type?: "ride" | "delivery" | "viagem" | "entrega" | null;
  origin?: string | null;
  destination?: string | null;
  origin_details?: string | null;
  destination_details?: string | null;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  origin_address: string;
  destination_address: string;
  // null = coordenada ausente/inválida no banco; nunca 0,0 inventado.
  origin_lat: number | null;
  origin_lng: number | null;
  destination_lat: number | null;
  destination_lng: number | null;
  status: RideRequestStatus;
  estimated_price?: number;
  suggested_price?: number;
  final_price?: number;
  estimated_duration?: number;
  actual_duration?: number;
  distance_km?: number;
  rating?: number | null;
  passenger_confirmed?: boolean | null;
  passenger_confirmed_at?: string | null;
  driver_rating?: number | { rating?: number; comment?: string } | null;
  driver_profile?: { name?: string | null } | null;
  driver?: {
    id?: string | null;
    name?: string | null;
    phone?: string | null;
    profile?: {
      avatar_url?: string | null;
    } | null;
    vehicle_model?: string | null;
    vehicle_plate?: string | null;
    rating?: number | null;
  } | null;
  passenger?: {
    id?: string | null;
    name?: string | null;
    phone?: string | null;
    avatar_url?: string | null;
    neighborhood?: string | null;
    pontos?: number | null;
  } | null;
  // Compartilhamento público NÃO mora na corrida: vive em ride_shares
  // (SafetyRideShareService). Carimbos "a caminho/chegou" não têm coluna;
  // os reais são driver_assigned_at/accepted_at/started_at/
  // passenger_on_board_at. Não reintroduzir campo sem fonte (onda12).
  driver_assigned_at?: string | null;
  passenger_on_board_at?: string | null;
  payment_method: string;
  departure_time?: string | null;
  observation?: string | null;
  // null = desconhecido: não existe fonte de verdade de pagamento da
  // corrida (sem coluna em ride_requests, sem tabela/RPC de pagamento de
  // corrida; payment_method é só o método). Nunca inventar "pending".
  payment_status: "pending" | "paid" | "failed" | null;
  accepted_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  cancelled_at?: string | null;
  cancellation_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Vehicle {
  id: string;
  driver_profile_id: string;
  type: "car" | "motorcycle" | "bicycle";
  brand: string;
  model: string;
  year: number;
  color: string;
  license_plate: string;
  capacity: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DriverStatus {
  driver_profile_id: string;
  is_online: boolean;
  is_available: boolean;
  current_location?: {
    latitude: number;
    longitude: number;
    accuracy: number;
  };
  last_seen: string;
}

export interface TripStats {
  total_trips: number;
  completed_trips: number;
  cancelled_trips: number;
  average_rating: number;
  total_earnings: number;
  total_distance_km: number;
  total_duration_minutes: number;
}

export interface DriverDashboard {
  driver_profile_id: string;
  stats: TripStats;
  status: DriverStatus;
  recent_trips: RideRequest[];
  earnings_today: number;
  earnings_week: number;
  earnings_month: number;
}
