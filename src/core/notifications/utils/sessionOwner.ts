import { SessionService } from "@/core/session/services/SessionService";

/**
 * Amarra de dono das mutations de notificação: o userId do chamador precisa
 * ser o da sessão ativa. Sem isso, um id capturado antes da troca de conta
 * na mesma aba dispararia push/e-mail em nome da conta anterior com o token
 * da atual — a Edge rejeita, mas só depois de efeitos locais (permissão e
 * inscrição no navegador, no caso do subscribe).
 */
export async function isSessionOwner(userId: string): Promise<boolean> {
  if (typeof userId !== "string" || !userId.trim()) return false;
  const user = await SessionService.getCurrentUser();
  return Boolean(user) && user!.id.toLowerCase() === userId.toLowerCase();
}
