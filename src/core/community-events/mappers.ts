import type { Json } from "@/integrations/supabase";
import type {
  EventParticipantRow,
  EventRow,
  PublicEvent,
  PublicEventCoordinateSource,
  PublicEventLocationType,
  PublicEventStatus,
} from "@/core/community-events/types";

export type EventRowWithLegacyCity = EventRow & {
  city?: string | null;
};

function isPublicEventStatus(value: string | null | undefined): value is PublicEventStatus {
  return value === "upcoming" || value === "ongoing" || value === "completed" || value === "cancelled";
}

function toPublicEventStatus(value: string | null | undefined): PublicEventStatus {
  // Fail-closed (arbitragem integração final, 13/12/2026): status fora do contrato
  // vira "unknown" — nunca "completed" (não inventa evento realizado) e nunca
  // público ativo (PUBLIC_ACTIVE_EVENT_STATUSES só tem upcoming/ongoing).
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : value;
  return isPublicEventStatus(normalized) ? normalized : "unknown";
}

/** Data válida (parseável) aparada; inválida/vazia/não-string vira null. */
export function toValidDateString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text || !Number.isFinite(Date.parse(text))) return null;
  return text;
}

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function trimmedOrNull(value: unknown): string | null {
  return trimmed(value) || null;
}

function toStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const text = trimmed(item);
    const key = text.toLocaleLowerCase("pt-BR");
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out.length > 0 ? out : null;
}

function toNonNegativeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function toNonNegativeInt(value: unknown): number | null {
  const n = toNonNegativeNumber(value);
  return n === null ? null : Math.floor(n);
}

function toCoordinate(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;
}

function toBooleanOrNull(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function toLocationType(value: string | null | undefined): PublicEventLocationType | null {
  if (value === "physical" || value === "online" || value === "hybrid") return value;
  return null;
}

function toCoordinateSource(value: string | null | undefined): PublicEventCoordinateSource | null {
  if (value === "exact" || value === "geocoded" || value === "approximate") return value;
  return null;
}

function toJsonArray(value: Json | null | undefined): Json[] | null {
  return Array.isArray(value) ? value : null;
}

function toJsonRecord(value: Json | null | undefined): Record<string, Json> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, Json>;
}

export function mapEventRow(row: EventRowWithLegacyCity): PublicEvent {
  const date = toValidDateString(row.date);
  const rawEnd = toValidDateString(row.end_date);
  // Fim inválido ou anterior ao início não sustenta evento em andamento.
  const endDate = rawEnd && date && Date.parse(rawEnd) >= Date.parse(date) ? rawEnd : null;
  const maxParticipants = (() => {
    const n = toNonNegativeInt(row.max_participants);
    return n !== null && n > 0 ? n : null;
  })();
  const currentParticipants = toNonNegativeInt(row.current_participants) ?? 0;
  const status = toPublicEventStatus(row.status);
  return {
    id: row.id,
    title: trimmed(row.title),
    description: trimmed(row.description),
    // Sem data de início válida, nada de ativo: status cai pra completed abaixo.
    date: date ?? "",
    end_date: endDate,
    event_date: toValidDateString(row.event_date),
    location: trimmed(row.location),
    location_id: row.location_id,
    organizer_profile_id: row.organizer_profile_id,
    category: trimmed(row.category) || "comunitario",
    image_url: trimmedOrNull(row.image_url),
    subtitle: trimmedOrNull(row.subtitle),
    tags: toStringArray(row.tags),
    duration_minutes: toNonNegativeInt(row.duration_minutes),
    timezone: trimmedOrNull(row.timezone),
    location_type: toLocationType(row.location_type),
    venue_name: trimmedOrNull(row.venue_name),
    address: trimmedOrNull(row.address),
    neighborhood: trimmedOrNull(row.neighborhood),
    city: trimmedOrNull(row.city),
    state: trimmedOrNull(row.state),
    zipcode: trimmedOrNull(row.zipcode),
    online_url: trimmedOrNull(row.online_url),
    online_platform: trimmedOrNull(row.online_platform),
    location_instructions: trimmedOrNull(row.location_instructions),
    is_free: toBooleanOrNull(row.is_free),
    price: toNonNegativeNumber(row.price),
    waitlist_enabled: toBooleanOrNull(row.waitlist_enabled),
    requirements: toStringArray(row.requirements),
    what_to_bring: toStringArray(row.what_to_bring),
    age_restriction: trimmedOrNull(row.age_restriction),
    dress_code: trimmedOrNull(row.dress_code),
    accessibility_info: trimmedOrNull(row.accessibility_info),
    banner_image_url: trimmedOrNull(row.banner_image_url),
    video_url: trimmedOrNull(row.video_url),
    gallery: toJsonArray(row.gallery),
    schedule: toJsonArray(row.schedule),
    faq: toJsonArray(row.faq),
    meta_title: trimmedOrNull(row.meta_title),
    meta_description: trimmedOrNull(row.meta_description),
    meta_keywords: toStringArray(row.meta_keywords),
    features: toJsonRecord(row.features),
    organizer_contact: toJsonRecord(row.organizer_contact),
    published_at: toValidDateString(row.published_at),
    max_participants: maxParticipants,
    current_participants: maxParticipants !== null
      ? Math.min(currentParticipants, maxParticipants)
      : currentParticipants,
    status: date === null && (status === "upcoming" || status === "ongoing")
      ? "completed"
      : status,
    created_at: toValidDateString(row.created_at) ?? "",
    updated_at: toValidDateString(row.updated_at) ?? "",
    latitude: toCoordinate(row.latitude, -90, 90),
    longitude: toCoordinate(row.longitude, -180, 180),
    coordinate_source: toCoordinateSource(row.coordinate_source),
  };
}

/**
 * Participante fail-closed: sem profile_id a linha é descartada (null);
 * datas inválidas não viram check-in/entrada falsos; perfil normalizado.
 */
export function mapEventParticipantRow(row: unknown): EventParticipantRow | null {
  if (!row || typeof row !== "object") return null;
  const raw = row as Record<string, unknown>;
  const profileId = trimmed(raw.profile_id);
  if (!profileId) return null;
  const profileRaw = Array.isArray(raw.profiles) ? raw.profiles[0] : raw.profiles;
  const profile = profileRaw && typeof profileRaw === "object"
    ? {
        id: trimmed((profileRaw as Record<string, unknown>).id) || profileId,
        name: trimmedOrNull((profileRaw as Record<string, unknown>).name),
        avatar_url: trimmedOrNull((profileRaw as Record<string, unknown>).avatar_url),
      }
    : null;
  return {
    profile_id: profileId,
    joined_at: toValidDateString(raw.joined_at) ?? "",
    checked_in_at: toValidDateString(raw.checked_in_at),
    profiles: profile,
  };
}
