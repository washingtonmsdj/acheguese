/**
 * SSOT do estado de mutações de moderação em /admin/usuarios.
 *
 * Uma ação de moderação (suspender, remover suspensão, verificar) só
 * está concluída com o ack do serviço. Enquanto ela está em voo:
 * - o mesmo usuário não recebe outra ação (sem duplo envio nem corrida
 *   suspender × verificar sobre o mesmo alvo);
 * - o diálogo de suspensão não fecha (Esc/X/Cancelar), para o motivo
 *   não se perder antes de saber se a suspensão entrou.
 */

export interface PendingModerationEntry {
  isPending: boolean;
  targetId?: string | null;
}

/** Usuários com ação de moderação em voo (sem duplicados nem vazios). */
export function collectPendingModerationTargets(
  entries: ReadonlyArray<PendingModerationEntry>,
): string[] {
  const targets: string[] = [];
  for (const entry of entries) {
    const targetId = entry.targetId?.trim();
    if (!entry.isPending || !targetId) continue;
    if (!targets.includes(targetId)) targets.push(targetId);
  }
  return targets;
}

export function isModerationTargetPending(
  pendingTargets: readonly string[],
  targetId: string | null | undefined,
): boolean {
  const normalized = targetId?.trim();
  if (!normalized) return false;
  return pendingTargets.includes(normalized);
}

/** Nova ação só começa se o alvo não tiver outra em voo. */
export function canStartModeration(
  pendingTargets: readonly string[],
  targetId: string | null | undefined,
): boolean {
  return Boolean(targetId?.trim()) && !isModerationTargetPending(pendingTargets, targetId);
}

/** Diálogo de suspensão só fecha fora de voo (sucesso fecha via ack). */
export function canCloseSuspendDialog(isPending: boolean): boolean {
  return !isPending;
}

export function canSubmitSuspend(input: {
  isPending: boolean;
  reason: string;
  targetId: string | null | undefined;
  pendingTargets: readonly string[];
}): boolean {
  return (
    !input.isPending &&
    input.reason.trim().length > 0 &&
    canStartModeration(input.pendingTargets, input.targetId)
  );
}
