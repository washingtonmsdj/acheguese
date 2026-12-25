/**
 * Horário de saída da corrida.
 *
 * O campo `datetime-local` trabalha em hora local e sem fuso. Preencher esse
 * campo com `toISOString()` (que é UTC) atrasa a corrida em três horas em
 * Salvador; por isso a conversão mora só aqui.
 */
export const RIDE_SCHEDULE_MIN_HOURS = 2;
export const RIDE_SCHEDULE_MAX_DAYS = 7;

const HOUR_MS = 60 * 60 * 1000;

export function toLocalDateTimeInputValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function getRideScheduleWindow(now: Date = new Date()) {
  const min = new Date(now.getTime() + RIDE_SCHEDULE_MIN_HOURS * HOUR_MS);
  if (min.getSeconds() > 0 || min.getMilliseconds() > 0) {
    min.setMinutes(min.getMinutes() + 1, 0, 0);
  }
  return {
    min,
    max: new Date(now.getTime() + RIDE_SCHEDULE_MAX_DAYS * 24 * HOUR_MS),
  };
}

export function getRideScheduleError(
  localValue: string,
  now: Date = new Date(),
): string | null {
  if (!localValue) return "Escolha o dia e a hora";
  const time = new Date(localValue).getTime();
  if (Number.isNaN(time)) return "Horário inválido";
  if (time < now.getTime() + RIDE_SCHEDULE_MIN_HOURS * HOUR_MS) {
    return `Agende com pelo menos ${RIDE_SCHEDULE_MIN_HOURS} horas de antecedência`;
  }
  if (time > now.getTime() + RIDE_SCHEDULE_MAX_DAYS * 24 * HOUR_MS) {
    return `Dá para agendar até ${RIDE_SCHEDULE_MAX_DAYS} dias à frente`;
  }
  return null;
}

/** Só corrida agendada usa o campo; as demais saem na hora do envio. */
export function resolveDepartureTimeIso(
  isScheduled: boolean,
  localValue: string,
  now: Date = new Date(),
): string {
  return (isScheduled ? new Date(localValue) : now).toISOString();
}
