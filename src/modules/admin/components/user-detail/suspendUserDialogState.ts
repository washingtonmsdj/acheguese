/**
 * SSOT do diálogo de suspensão do detalhe do usuário (onda 335A).
 *
 * O formulário pertence a um alvo: motivo/duração escritos para um usuário
 * nunca valem para outro nem sobrevivem ao fechamento. Enquanto a suspensão
 * está em voo (sem ack do serviço), o diálogo não fecha e nada é editável —
 * fechar só com ack exato, como nas demais filas de moderação.
 */

export const SUSPENSION_DURATIONS = [
  { value: "1", label: "1 dia", days: 1 },
  { value: "3", label: "3 dias", days: 3 },
  { value: "7", label: "7 dias", days: 7 },
  { value: "14", label: "14 dias", days: 14 },
  { value: "30", label: "30 dias", days: 30 },
  { value: "permanent", label: "Permanente", days: 36500 },
] as const;

export const DEFAULT_SUSPENSION_DURATION = "7";

export type SuspensionDuration = (typeof SUSPENSION_DURATIONS)[number];

/** Duração fora do contrato não vira 7 dias inventados: é `null`. */
export function resolveSuspensionDuration(
  value: string,
): SuspensionDuration | null {
  return SUSPENSION_DURATIONS.find((option) => option.value === value) ?? null;
}

export function canCloseSuspendUserDialog(loading: boolean): boolean {
  return !loading;
}

export function canSubmitSuspendUser(params: {
  loading: boolean;
  reason: string;
  duration: string;
}): boolean {
  return (
    !params.loading &&
    params.reason.trim().length > 0 &&
    resolveSuspensionDuration(params.duration) !== null
  );
}
