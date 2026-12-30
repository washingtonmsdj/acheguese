import {
  CONTEXT_LABELS,
  type TrustContextFilter,
} from "./TrustEventsQueue.constants";

/** Contagem só é fato se inteiro >= 0; ausente/NaN/negativo/fracionado = sem leitura. */
export function validCount(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

export function formatCount(value: unknown): string {
  const count = validCount(value);
  return count === null ? "—" : String(count);
}

export function isKnownContextFilter(
  value: unknown,
): value is TrustContextFilter {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(CONTEXT_LABELS, value)
  );
}

export interface SelectAllState {
  allSelected: boolean;
  disabled: boolean;
  inconsistent: boolean;
  label: string;
}

export function deriveSelectAllState(
  selectedEventsCount: unknown,
  filteredEventsCount: unknown,
): SelectAllState {
  const selected = validCount(selectedEventsCount);
  const filtered = validCount(filteredEventsCount);
  if (selected === null || filtered === null || selected > filtered) {
    return {
      allSelected: false,
      disabled: true,
      inconsistent: true,
      label: `Selecionar todos (${formatCount(selectedEventsCount)} de ${formatCount(filteredEventsCount)})`,
    };
  }
  const allSelected = filtered > 0 && selected === filtered;
  return {
    allSelected,
    disabled: filtered === 0,
    inconsistent: false,
    label: allSelected
      ? `Limpar selecao (${selected})`
      : `Selecionar todos (${selected} de ${filtered})`,
  };
}
