/**
 * SSOT do detalhe de motorista no admin de usuários.
 *
 * Desconhecido nunca vira fato: contador/taxa/nota nulos ou fora do contrato
 * são `null` (não 0), booleano ausente/inválido é `null` (não false/"pendente"/
 * "não habilitada") e ausência de linha de presença é presença desconhecida
 * (não offline). Linha de outro perfil ou presença duplicada é ack malformado
 * e aborta a leitura — nunca sobrepõe dados de outra pessoa no alvo.
 */

export interface AdminDriverDetailRow {
  profile_id: unknown;
  license_number: unknown;
  license_category: unknown;
  license_expiry: unknown;
  license_state: unknown;
  vehicle_type: unknown;
  vehicle_plate: unknown;
  vehicle_model: unknown;
  vehicle_year: unknown;
  vehicle_color: unknown;
  documents_verified: unknown;
  documents_verified_at: unknown;
  background_check_status: unknown;
  background_check_date: unknown;
  rating: unknown;
  total_rides: unknown;
  total_rides_completed: unknown;
  total_rides_cancelled: unknown;
  acceptance_rate: unknown;
  cancellation_rate: unknown;
  can_do_rides: unknown;
  can_do_delivery: unknown;
  created_at: unknown;
  updated_at: unknown;
}

export interface AdminDriverPresenceInput {
  profile_id: unknown;
  is_online: unknown;
  is_available: unknown;
  current_lat: unknown;
  current_lng: unknown;
  last_location_update: unknown;
  last_seen_at: unknown;
  active_ride_id: unknown;
  active_ride_mode: unknown;
}

export interface AdminDriverDetail {
  profile_id: string;
  license_number: string | null;
  license_category: string | null;
  license_expiry: string | null;
  license_state: string | null;
  vehicle_type: string | null;
  vehicle_plate: string | null;
  vehicle_model: string | null;
  vehicle_year: number | null;
  vehicle_color: string | null;
  documents_verified: boolean | null;
  documents_verified_at: string | null;
  background_check_status: string | null;
  background_check_date: string | null;
  rating: number | null;
  total_rides: number | null;
  total_rides_completed: number | null;
  total_rides_cancelled: number | null;
  acceptance_rate: number | null;
  cancellation_rate: number | null;
  can_do_rides: boolean | null;
  can_do_delivery: boolean | null;
  created_at: string;
  updated_at: string;
  is_online: boolean | null;
  is_available: boolean | null;
  current_lat: number | null;
  current_lng: number | null;
  last_location_update: string | null;
  last_seen_at: string | null;
  active_ride_id: string | null;
  active_ride_mode: string | null;
}

function provenString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function provenBoolean(value: unknown): boolean | null {
  return value === true || value === false ? value : null;
}

/** Contagem provada: inteira >= 0. Zero provado continua 0. */
export function provenDriverCount(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

/** Taxa provada em percentual: finita em [0, 100]. */
export function provenDriverRate(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 100
    ? value
    : null;
}

/** Nota provada: finita em (0, 5]; 0 não é nota, é ausência disfarçada. */
export function provenDriverRating(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= 5
    ? value
    : null;
}

function provenVehicleYear(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : null;
}

function provenCoordinates(
  lat: unknown,
  lng: unknown,
): { current_lat: number | null; current_lng: number | null } {
  const latOk =
    typeof lat === "number" && Number.isFinite(lat) && lat >= -90 && lat <= 90;
  const lngOk =
    typeof lng === "number" &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180;
  // Coordenada só existe como par provado; metade inválida não vira ponto.
  return latOk && lngOk
    ? { current_lat: lat as number, current_lng: lng as number }
    : { current_lat: null, current_lng: null };
}

export function normalizeAdminDriverDetail(
  profileId: string,
  row: AdminDriverDetailRow,
  presenceRows: readonly AdminDriverPresenceInput[],
): AdminDriverDetail {
  if (row.profile_id !== profileId) {
    throw new Error("Detalhe de motorista retornado para outro perfil.");
  }
  if (presenceRows.length > 1) {
    throw new Error("Presença de motorista duplicada para o perfil.");
  }
  const presence = presenceRows[0] ?? null;
  if (presence && presence.profile_id !== profileId) {
    throw new Error("Presença de motorista retornada para outro perfil.");
  }

  const activeRideId = presence ? provenString(presence.active_ride_id) : null;
  const coordinates = presence
    ? provenCoordinates(presence.current_lat, presence.current_lng)
    : { current_lat: null, current_lng: null };

  return {
    profile_id: profileId,
    license_number: provenString(row.license_number),
    license_category: provenString(row.license_category),
    license_expiry: provenString(row.license_expiry),
    license_state: provenString(row.license_state),
    vehicle_type: provenString(row.vehicle_type),
    vehicle_plate: provenString(row.vehicle_plate),
    vehicle_model: provenString(row.vehicle_model),
    vehicle_year: provenVehicleYear(row.vehicle_year),
    vehicle_color: provenString(row.vehicle_color),
    documents_verified: provenBoolean(row.documents_verified),
    documents_verified_at: provenString(row.documents_verified_at),
    background_check_status: provenString(row.background_check_status),
    background_check_date: provenString(row.background_check_date),
    rating: provenDriverRating(row.rating),
    total_rides: provenDriverCount(row.total_rides),
    total_rides_completed: provenDriverCount(row.total_rides_completed),
    total_rides_cancelled: provenDriverCount(row.total_rides_cancelled),
    acceptance_rate: provenDriverRate(row.acceptance_rate),
    cancellation_rate: provenDriverRate(row.cancellation_rate),
    can_do_rides: provenBoolean(row.can_do_rides),
    can_do_delivery: provenBoolean(row.can_do_delivery),
    created_at: provenString(row.created_at) ?? "",
    updated_at: provenString(row.updated_at) ?? "",
    // Sem linha de presença: desconhecido, nunca offline inventado.
    is_online: presence ? provenBoolean(presence.is_online) : null,
    is_available: presence ? provenBoolean(presence.is_available) : null,
    ...coordinates,
    last_location_update: presence
      ? provenString(presence.last_location_update)
      : null,
    last_seen_at: presence ? provenString(presence.last_seen_at) : null,
    active_ride_id: activeRideId,
    active_ride_mode:
      activeRideId && presence ? provenString(presence.active_ride_mode) : null,
  };
}

/** Rótulo de métrica: desconhecido é "N/A", zero provado é "0". */
export function driverMetricLabel(value: number | null): string {
  return value === null ? "N/A" : String(value);
}

export function driverRateLabel(value: number | null): string {
  return value === null ? "N/A" : `${value}%`;
}

export function driverModalityLabel(
  canDoRides: boolean | null,
  canDoDelivery: boolean | null,
): string {
  if (canDoRides === true && canDoDelivery === true) {
    return "Corridas e entregas";
  }
  if (canDoRides === true && canDoDelivery === false) return "Corridas";
  if (canDoDelivery === true && canDoRides === false) return "Entregas";
  if (canDoRides === false && canDoDelivery === false) {
    return "Não habilitada";
  }
  if (canDoRides === true) return "Corridas · entregas: desconhecido";
  if (canDoDelivery === true) return "Entregas · corridas: desconhecido";
  return "Desconhecida";
}

export function documentsVerifiedLabel(value: boolean | null): string {
  if (value === true) return "Documentos verificados";
  if (value === false) return "Documentos pendentes";
  return "Verificação desconhecida";
}
