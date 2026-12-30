/**
 * SSOT do fechamento dos dialogos de mutacao de role (revogar/renovar).
 *
 * Enquanto a mutacao esta em voo, o dialogo nao fecha (Esc/X/Cancelar):
 * fechar apagaria motivo/prazo antes do ack e o admin nao saberia se a
 * decisao entrou. O fechamento de sucesso continua vindo do onSuccess.
 */
export function canCloseRoleMutationDialog(isPending: boolean): boolean {
  return !isPending;
}
