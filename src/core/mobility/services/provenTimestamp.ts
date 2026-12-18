/**
 * Timestamp provado (SSOT das leituras de mobilidade): ISO com hora e fuso
 * explícitos e data de calendário real. Data sem hora ("2026-12-10") é
 * meia-noite UTC inventada — em America/Sao_Paulo cai no dia anterior;
 * string qualquer ("ontem", só-espaços) e 30/02 não são instantes.
 * Sem prova devolve `null`; quem lê decide se ausência é legítima ou
 * corrupção de leitura (erro ≠ vazio).
 */
const TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

export function provenTimestamp(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = TIMESTAMP_PATTERN.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  // Rejeita rollover de calendário (ex.: 2026-02-30 virando 02/03):
  // os componentes UTC do instante têm de bater com os declarados
  // depois de aplicar o offset declarado.
  const offsetMinutes =
    match[8] === "Z"
      ? 0
      : (match[8].startsWith("-") ? -1 : 1) *
        (Number(match[8].slice(1, 3)) * 60 + Number(match[8].slice(4, 6)));
  if (Math.abs(offsetMinutes) > 14 * 60) return null;
  const shifted = new Date(parsed.getTime() + offsetMinutes * 60_000);
  if (
    shifted.getUTCFullYear() !== Number(year) ||
    shifted.getUTCMonth() + 1 !== Number(month) ||
    shifted.getUTCDate() !== Number(day) ||
    shifted.getUTCHours() !== Number(hour) ||
    shifted.getUTCMinutes() !== Number(minute) ||
    shifted.getUTCSeconds() !== Number(second)
  ) {
    return null;
  }
  return value;
}
