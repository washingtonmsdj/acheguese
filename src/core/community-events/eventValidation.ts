import type {
  CreateEventInput,
  UpdateEventInput,
} from "@/core/community-events/types";

export type EventInputValidation =
  | { valid: true }
  | { valid: false; message: string };

const VALID: EventInputValidation = { valid: true };

function invalid(message: string): EventInputValidation {
  return { valid: false, message };
}

function toTimestamp(value: string | null | undefined): number | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Intervalo do evento: a data de término nunca pode ser anterior ao início.
 * Espelha a constraint `events_end_date_not_before_start` do banco — a
 * validação no serviço existe pra devolver erro claro em PT-BR antes do
 * 23514 cru do PostgREST, e pra cobrir o update parcial (que funde o
 * intervalo novo com o que já está gravado).
 */
export function validateEventDateInterval(input: {
  date?: string | null;
  end_date?: string | null;
  event_date?: string | null;
}): EventInputValidation {
  const startsAt = toTimestamp(input.date);
  if (input.date != null && input.date !== "" && startsAt === null) {
    return invalid("A data de início do evento é inválida.");
  }

  const endsAt = toTimestamp(input.end_date);
  if (input.end_date != null && input.end_date !== "" && endsAt === null) {
    return invalid("A data de término do evento é inválida.");
  }

  if (input.event_date != null && input.event_date !== "" && toTimestamp(input.event_date) === null) {
    return invalid("A data do evento é inválida.");
  }

  if (startsAt !== null && endsAt !== null && endsAt < startsAt) {
    return invalid("A data de término deve ser igual ou posterior à data de início.");
  }

  return VALID;
}

function validateEventNumbers(input: {
  price?: number | null;
  is_free?: boolean | null;
  max_participants?: number | null;
  duration_minutes?: number | null;
  latitude?: number | null;
  longitude?: number | null;
}): EventInputValidation {
  if (input.price != null) {
    if (!Number.isFinite(input.price) || input.price < 0) {
      return invalid("O preço do evento não pode ser negativo.");
    }
    if (input.is_free === true && input.price > 0) {
      return invalid("Evento gratuito não pode ter preço maior que zero.");
    }
  }

  if (input.max_participants != null) {
    if (!Number.isInteger(input.max_participants) || input.max_participants < 1) {
      return invalid("A capacidade máxima deve ser um número inteiro maior que zero.");
    }
  }

  if (input.duration_minutes != null) {
    if (!Number.isInteger(input.duration_minutes) || input.duration_minutes <= 0) {
      return invalid("A duração deve ser um número inteiro de minutos maior que zero.");
    }
  }

  if (input.latitude != null && (!Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90)) {
    return invalid("A latitude do evento está fora do intervalo válido.");
  }

  if (input.longitude != null && (!Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180)) {
    return invalid("A longitude do evento está fora do intervalo válido.");
  }

  return VALID;
}

/** Criação: campos obrigatórios + intervalo + números. */
export function validateCreateEventInput(input: CreateEventInput): EventInputValidation {
  if (!input.title?.trim()) return invalid("O título do evento é obrigatório.");
  if (!input.date?.trim()) return invalid("A data de início do evento é obrigatória.");
  if (!input.location?.trim()) return invalid("O local do evento é obrigatório.");
  if (!input.category?.trim()) return invalid("A categoria do evento é obrigatória.");

  const interval = validateEventDateInterval(input);
  if (!interval.valid) return interval;

  return validateEventNumbers(input);
}

/**
 * Update parcial: valida os campos presentes. O intervalo precisa do estado
 * fundido (início/término novos + gravados) — quem chama passa `current`
 * quando mexe em `date`/`end_date`.
 */
export function validateUpdateEventInput(
  updates: UpdateEventInput,
  current?: { date?: string | null; end_date?: string | null } | null,
): EventInputValidation {
  if (updates.title !== undefined && !updates.title?.trim()) {
    return invalid("O título do evento não pode ficar vazio.");
  }

  if (updates.date !== undefined && !updates.date?.trim()) {
    return invalid("A data de início do evento não pode ficar vazia.");
  }

  const touchesInterval = updates.date !== undefined || updates.end_date !== undefined;
  if (touchesInterval) {
    const interval = validateEventDateInterval({
      date: updates.date ?? current?.date ?? null,
      end_date: updates.end_date ?? current?.end_date ?? null,
      event_date: updates.event_date,
    });
    if (!interval.valid) return interval;
  } else if (updates.event_date !== undefined) {
    const interval = validateEventDateInterval({ event_date: updates.event_date });
    if (!interval.valid) return interval;
  }

  return validateEventNumbers(updates);
}
