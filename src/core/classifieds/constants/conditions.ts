/**
 * Vocabulário único da condição do anúncio (SSOT).
 *
 * O formulário de criação grava novo/seminovo/usado; o de edição grava
 * texto livre do vendedor. Só o vocabulário conhecido ganha rótulo
 * canônico: texto livre é exibido como o vendedor declarou e ausência
 * é ausência — desconhecido nunca vira "Usado" inventado.
 */

export const CLASSIFIED_CONDITIONS = [
  { id: "novo", label: "Novo" },
  { id: "seminovo", label: "Seminovo" },
  { id: "usado", label: "Usado" },
] as const;

export type ClassifiedConditionId =
  (typeof CLASSIFIED_CONDITIONS)[number]["id"];

const LABEL_BY_ID = new Map<string, string>(
  CLASSIFIED_CONDITIONS.map((condition) => [condition.id, condition.label]),
);

/** Id canônico quando o valor é do vocabulário conhecido; senão null. */
export function normalizeClassifiedCondition(
  value: string | null | undefined,
): ClassifiedConditionId | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return LABEL_BY_ID.has(normalized)
    ? (normalized as ClassifiedConditionId)
    : null;
}

/**
 * Rótulo honesto para exibição: conhecido vira o rótulo canônico,
 * texto livre do vendedor é mostrado como declarado, vazio é null
 * (quem exibe omite o badge em vez de inventar condição).
 */
export function classifiedConditionLabel(
  value: string | null | undefined,
): string | null {
  const known = normalizeClassifiedCondition(value);
  if (known) return LABEL_BY_ID.get(known) ?? null;
  const declared = value?.trim();
  return declared ? declared : null;
}

/**
 * Filtro de condição: "todos"/ausente aceita tudo; o resto exige o
 * mesmo id canônico dos dois lados (caixa/espaço não quebram o match)
 * e condição desconhecida não casa com filtro conhecido.
 */
export function matchesClassifiedConditionFilter(
  condition: string | null | undefined,
  filterId: string | null | undefined,
): boolean {
  if (!filterId || filterId.trim().toLowerCase() === "todos") return true;
  const wanted = normalizeClassifiedCondition(filterId);
  if (!wanted) return false;
  return normalizeClassifiedCondition(condition) === wanted;
}
