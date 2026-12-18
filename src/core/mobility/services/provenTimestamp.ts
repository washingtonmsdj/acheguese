/**
 * Timestamp provado (SSOT das leituras de mobilidade): ISO com hora e fuso
 * explícitos e data de calendário real. Data sem hora ("2026-12-10") é
 * meia-noite UTC inventada — em America/Sao_Paulo cai no dia anterior;
 * string qualquer ("ontem", só-espaços) e 30/02 não são instantes.
 * Sem prova devolve `null`; quem lê decide se ausência é legítima ou
 * corrupção de leitura (erro ≠ vazio).
 *
 * Parser por posição fixa (sem regex aninhada — security/detect-unsafe-regex):
 * YYYY-MM-DDTHH:MM:SS[.f{1,6}](Z|±HH:MM)
 */
function digitsAt(value: string, start: number, length: number): number | null {
  let result = 0;
  for (let i = start; i < start + length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 48 || code > 57) return null;
    result = result * 10 + (code - 48);
  }
  return result;
}

export function provenTimestamp(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // Mínimo "2026-12-10T12:00:00Z" (20); máximo com fração de 6 + offset (32).
  if (value.length < 20 || value.length > 32) return null;
  if (
    value[4] !== "-" ||
    value[7] !== "-" ||
    value[10] !== "T" ||
    value[13] !== ":" ||
    value[16] !== ":"
  ) {
    return null;
  }
  const year = digitsAt(value, 0, 4);
  const month = digitsAt(value, 5, 2);
  const day = digitsAt(value, 8, 2);
  const hour = digitsAt(value, 11, 2);
  const minute = digitsAt(value, 14, 2);
  const second = digitsAt(value, 17, 2);
  if (
    year === null ||
    month === null ||
    day === null ||
    hour === null ||
    minute === null ||
    second === null
  ) {
    return null;
  }

  let cursor = 19;
  if (value[cursor] === ".") {
    let fractionDigits = 0;
    cursor += 1;
    while (cursor < value.length) {
      const code = value.charCodeAt(cursor);
      if (code < 48 || code > 57) break;
      fractionDigits += 1;
      cursor += 1;
    }
    if (fractionDigits < 1 || fractionDigits > 6) return null;
  }

  let offsetMinutes = 0;
  if (value[cursor] === "Z") {
    if (cursor !== value.length - 1) return null;
  } else if (value[cursor] === "+" || value[cursor] === "-") {
    if (cursor + 6 !== value.length || value[cursor + 3] !== ":") return null;
    const offsetHour = digitsAt(value, cursor + 1, 2);
    const offsetMinute = digitsAt(value, cursor + 4, 2);
    if (offsetHour === null || offsetMinute === null) return null;
    offsetMinutes =
      (value[cursor] === "-" ? -1 : 1) * (offsetHour * 60 + offsetMinute);
  } else {
    return null;
  }
  if (Math.abs(offsetMinutes) > 14 * 60) return null;

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  // Rejeita rollover de calendário (ex.: 2026-02-30 virando 02/03):
  // os componentes UTC do instante têm de bater com os declarados
  // depois de aplicar o offset declarado.
  const shifted = new Date(parsed.getTime() + offsetMinutes * 60_000);
  if (
    shifted.getUTCFullYear() !== year ||
    shifted.getUTCMonth() + 1 !== month ||
    shifted.getUTCDate() !== day ||
    shifted.getUTCHours() !== hour ||
    shifted.getUTCMinutes() !== minute ||
    shifted.getUTCSeconds() !== second
  ) {
    return null;
  }
  return value;
}
