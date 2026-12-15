/**
 * DRIVER LOCATION INPUT - Portão de escrita da posição e da disponibilidade
 *
 * Juiz único dos valores que cruzam pro broker `mobility-rpc` nas ações
 * `updateDriverLocation` e `updateDriverAvailability` (onda49). As ondas
 * 19–25 julgaram as coordenadas de LEITURA (`coordinatePair.ts`); a ESCRITA
 * de posição nunca tinha sido julgada no app — o `MobilityRpcService`
 * repassava lat/lng/accuracy/heading/speed/altitude crus e nenhum chamador
 * julgava (`TrackingService.updatePosition` entrega o `GeolocationCoords`
 * cru; `updateDriverAvailability` aceitava até par pela metade).
 *
 * O contrato a jusante já existe e é estrito — o defeito era a camada do
 * app repassar o valor cru e deixar o usuário ler o erro em inglês:
 * - Broker `mobility-rpc` (`handleUpdateDriverLocation`): lat/lng via
 *   `optionalBoundedNumber` (finitos, |lat| <= 90, |lng| <= 180) e
 *   obrigatórios ("Valid driver coordinates are required"); opcionais
 *   julgados por faixa — accuracy [0, 100000], heading [0, 360],
 *   speed [0, 1000], altitude [-1000, 20000] — qualquer desvio é
 *   "Invalid <campo>" em inglês e derruba a publicação inteira.
 * - Broker (`handleUpdateDriverAvailability`): `availabilityAction` no
 *   conjunto fechado de 5, `rideMode` em {ride, motoboy}, lat/lng nas
 *   mesmas faixas do globo e o par OBRIGATÓRIO no `set_available`
 *   ("Valid coordinates are required to become available").
 * - `driverProfileId` é `requireUuid` nos dois handlers.
 *
 * Postura por campo (deliberada, documentada):
 * - Coordenada (o dado essencial): sem prova, NÃO cruza — recusa em PT.
 *   Par é unidade (doutrina do `coordinatePair.ts`): metade de par não
 *   viaja, e `set_available` sem o par é recusado aqui, não no broker.
 * - Telemetria opcional (accuracy/heading/speed/altitude): é dado de
 *   sensor "best effort" — o GPS devolve `heading` NaN com o veículo
 *   parado (contrato da Geolocation API) e isso NÃO pode derrubar a
 *   publicação da posição, como derruba hoje no broker. Valor opcional
 *   sem prova (ausente, não-número, não-finito ou fora da faixa do
 *   broker) é DESCARTADO e viaja como ausência — que é exatamente o
 *   contrato do broker pros opcionais. Nunca se inventa um valor: o que
 *   não foi provado não cruza, e a posição provada não é refém dele.
 */

import { isValidUUID } from "@/shared/utils/validation";

export const DRIVER_LOCATION_LAT_MIN = -90;
export const DRIVER_LOCATION_LAT_MAX = 90;
export const DRIVER_LOCATION_LNG_MIN = -180;
export const DRIVER_LOCATION_LNG_MAX = 180;

export const DRIVER_ACCURACY_MIN = 0;
export const DRIVER_ACCURACY_MAX = 100000;
export const DRIVER_HEADING_MIN = 0;
export const DRIVER_HEADING_MAX = 360;
export const DRIVER_SPEED_MIN = 0;
export const DRIVER_SPEED_MAX = 1000;
export const DRIVER_ALTITUDE_MIN = -1000;
export const DRIVER_ALTITUDE_MAX = 20000;

export const DRIVER_AVAILABILITY_ACTIONS = [
  "go_online",
  "go_offline",
  "set_available",
  "pause_available",
  "heartbeat",
] as const;

export const DRIVER_RIDE_MODES = ["ride", "motoboy"] as const;

export type DriverAvailabilityAction =
  (typeof DRIVER_AVAILABILITY_ACTIONS)[number];
export type DriverRideMode = (typeof DRIVER_RIDE_MODES)[number];

export interface ProvenDriverLocationInput {
  driverProfileId: string;
  lat: number;
  lng: number;
  accuracy?: number;
  heading?: number;
  speed?: number;
  altitude?: number;
}

export interface ProvenDriverAvailabilityInput {
  driverProfileId: string;
  availabilityAction: DriverAvailabilityAction;
  rideMode?: DriverRideMode;
  lat?: number;
  lng?: number;
}

// Formato canônico único cliente/broker (`isValidUUID` dos dois lados;
// o broker `mobility-rpc` migrou no lote Edge do ratchet — o efeito lá só
// vale com o deploy da função no lote Edge aprovado).
function assertDriverProfileId(value: unknown): string {
  if (typeof value !== "string" || !isValidUUID(value.trim())) {
    throw new Error("Perfil do motorista inválido.");
  }
  return value.trim();
}

function provenRequiredCoordinate(
  value: unknown,
  label: "Latitude" | "Longitude",
  min: number,
  max: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} do motorista inválida.`);
  }
  return value;
}

function provenOptionalCoordinate(
  value: unknown,
  min: number,
  max: number,
): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    return undefined;
  }
  return value;
}

/**
 * Telemetria opcional do GPS: só viaja o valor provado (número finito
 * dentro da faixa do broker); o resto é ausência — ver o cabeçalho.
 */
function provenOptionalTelemetry(
  value: unknown,
  min: number,
  max: number,
): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    return undefined;
  }
  return value;
}

/**
 * Escrita de posição do motorista (`updateDriverLocation`): par de
 * coordenadas obrigatório e provado no globo; telemetria opcional só
 * viaja provada. Sem prova de posição, recusa em PT antes do broker.
 */
export function sanitizeDriverLocationInput(input: {
  driverProfileId: unknown;
  lat: unknown;
  lng: unknown;
  accuracy?: unknown;
  heading?: unknown;
  speed?: unknown;
  altitude?: unknown;
}): ProvenDriverLocationInput {
  const driverProfileId = assertDriverProfileId(input?.driverProfileId);
  const lat = provenRequiredCoordinate(
    input?.lat,
    "Latitude",
    DRIVER_LOCATION_LAT_MIN,
    DRIVER_LOCATION_LAT_MAX,
  );
  const lng = provenRequiredCoordinate(
    input?.lng,
    "Longitude",
    DRIVER_LOCATION_LNG_MIN,
    DRIVER_LOCATION_LNG_MAX,
  );

  const proven: ProvenDriverLocationInput = { driverProfileId, lat, lng };
  const accuracy = provenOptionalTelemetry(input.accuracy, DRIVER_ACCURACY_MIN, DRIVER_ACCURACY_MAX);
  if (accuracy !== undefined) proven.accuracy = accuracy;
  const heading = provenOptionalTelemetry(input.heading, DRIVER_HEADING_MIN, DRIVER_HEADING_MAX);
  if (heading !== undefined) proven.heading = heading;
  const speed = provenOptionalTelemetry(input.speed, DRIVER_SPEED_MIN, DRIVER_SPEED_MAX);
  if (speed !== undefined) proven.speed = speed;
  const altitude = provenOptionalTelemetry(input.altitude, DRIVER_ALTITUDE_MIN, DRIVER_ALTITUDE_MAX);
  if (altitude !== undefined) proven.altitude = altitude;
  return proven;
}

/**
 * Escrita de disponibilidade do motorista (`updateDriverAvailability`):
 * ação no conjunto fechado do broker, modo no conjunto fechado, e o par
 * de coordenadas como unidade — metade não viaja e `set_available`
 * exige o par provado, como o broker exige.
 */
export function sanitizeDriverAvailabilityInput(input: {
  driverProfileId: unknown;
  availabilityAction: unknown;
  rideMode?: unknown;
  lat?: unknown;
  lng?: unknown;
}): ProvenDriverAvailabilityInput {
  const driverProfileId = assertDriverProfileId(input?.driverProfileId);

  if (
    typeof input?.availabilityAction !== "string" ||
    !(DRIVER_AVAILABILITY_ACTIONS as readonly string[]).includes(input.availabilityAction)
  ) {
    throw new Error("Ação de disponibilidade inválida.");
  }
  const availabilityAction = input.availabilityAction as DriverAvailabilityAction;

  let rideMode: DriverRideMode | undefined;
  if (input.rideMode !== undefined && input.rideMode !== null && input.rideMode !== "") {
    if (
      typeof input.rideMode !== "string" ||
      !(DRIVER_RIDE_MODES as readonly string[]).includes(input.rideMode)
    ) {
      throw new Error("Modo de corrida inválido.");
    }
    rideMode = input.rideMode as DriverRideMode;
  }

  const hasLat = input.lat !== undefined && input.lat !== null;
  const hasLng = input.lng !== undefined && input.lng !== null;
  if (hasLat !== hasLng) {
    throw new Error("Coordenadas do motorista incompletas: informe latitude e longitude.");
  }

  let lat: number | undefined;
  let lng: number | undefined;
  if (hasLat && hasLng) {
    lat = provenOptionalCoordinate(input.lat, DRIVER_LOCATION_LAT_MIN, DRIVER_LOCATION_LAT_MAX);
    lng = provenOptionalCoordinate(input.lng, DRIVER_LOCATION_LNG_MIN, DRIVER_LOCATION_LNG_MAX);
    if (lat === undefined) throw new Error("Latitude do motorista inválida.");
    if (lng === undefined) throw new Error("Longitude do motorista inválida.");
  } else if (availabilityAction === "set_available") {
    throw new Error("Coordenadas válidas são obrigatórias para ficar disponível.");
  }

  const proven: ProvenDriverAvailabilityInput = {
    driverProfileId,
    availabilityAction,
  };
  if (rideMode !== undefined) proven.rideMode = rideMode;
  if (lat !== undefined && lng !== undefined) {
    proven.lat = lat;
    proven.lng = lng;
  }
  return proven;
}
