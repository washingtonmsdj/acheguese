/**
 * Estado dos diálogos de moderação de issues comunitárias (onda 343A).
 *
 * SSOT das regras de voo/alvo: uma mutação de moderação em voo trava abrir,
 * fechar, trocar de alvo e disparar outra ação; o diálogo só fecha no ack e
 * só se ainda for o do alvo comandado. Rascunho (motivo/status) nunca atravessa
 * de um alvo para outro.
 */

export type IssueModerationDialogKind = "remove" | "status";

export interface OpenIssueModerationDialog {
  kind: IssueModerationDialogKind;
  issueId: string;
}

export interface IssueModerationPending {
  remove: boolean;
  status: boolean;
  clearReview: boolean;
}

export function isIssueModerationPending(pending: IssueModerationPending): boolean {
  return pending.remove || pending.status || pending.clearReview;
}

/** Abrir/trocar de alvo só sem nenhuma moderação em voo e com alvo válido. */
export function canOpenIssueModerationDialog(
  pending: IssueModerationPending,
  issueId: string | null | undefined,
): boolean {
  return !isIssueModerationPending(pending) && Boolean(issueId?.trim());
}

/** Fechar (Esc/X/Cancelar) só sem a mutação daquele diálogo em voo. */
export function canCloseIssueModerationDialog(isDialogMutationPending: boolean): boolean {
  return !isDialogMutationPending;
}

/**
 * O ack só fecha/limpa o diálogo se ele ainda estiver aberto para o mesmo
 * tipo de ação e o mesmo alvo comandado — nunca o diálogo de outro issue.
 */
export function shouldCloseIssueDialogOnAck(
  openDialog: OpenIssueModerationDialog | null,
  kind: IssueModerationDialogKind,
  commandedIssueId: string,
): boolean {
  return (
    openDialog !== null &&
    openDialog.kind === kind &&
    Boolean(commandedIssueId.trim()) &&
    openDialog.issueId === commandedIssueId
  );
}
