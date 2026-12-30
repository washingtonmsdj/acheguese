/**
 * HighlightForm.model — conversões honestas do formulário de destaque.
 *
 * O instante gravado é ISO/UTC; o input `datetime-local` fala horário de
 * parede local. Cortar o ISO (`slice(0, 16)`) exibe o horário UTC como se
 * fosse local e cada editar+salvar desloca início/fim pelo fuso. Aqui a
 * ida converte UTC→local e a volta local→UTC: round-trip é identidade.
 *
 * Valor gravado inválido não vira campo vazio silencioso (salvar apagaria
 * a data sem o admin saber): volta `invalid: true` para o form declarar
 * o erro e bloquear até corrigir/limpar conscientemente.
 */

export interface HighlightLocalInput {
  /** Valor para o input datetime-local ("" = sem data). */
  value: string;
  /** true quando havia data gravada, mas ela não é um instante válido. */
  invalid: boolean;
}

export function highlightIsoToLocalInput(
  iso?: string | null,
): HighlightLocalInput {
  if (!iso) return { value: "", invalid: false };
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return { value: "", invalid: true };
  const localTime = new Date(
    parsed.getTime() - parsed.getTimezoneOffset() * 60_000,
  );
  return { value: localTime.toISOString().slice(0, 16), invalid: false };
}

/**
 * Volta do input local para ISO/UTC. Vazio = sem data (undefined).
 * Inválido devolve null — quem chama declara o erro, nada é inventado.
 */
export function highlightLocalInputToIso(
  value: string,
): string | undefined | null {
  if (!value) return undefined;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/**
 * Posição é inteiro >= 0 explícito. Vazio/inválido/negativo/fração
 * devolve null (erro declarado) — nunca 0 ou truncamento inventados.
 */
export function parseHighlightPosition(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}
