/**
 * issueSupportErrors — SSOT das recusas do apoio a problema urbano.
 *
 * A RPC `toggle_community_issue_support` levanta exceção com o código
 * como mensagem e o service relança o erro cru; sem este mapa, o clique
 * em "apoiar" terminava em silêncio (onda 245). Só códigos que a RPC
 * realmente levanta; qualquer outra forma cai na mensagem genérica.
 */

export const ISSUE_SUPPORT_ERROR_MESSAGES = {
  verified_residence_required:
    "Confirme sua residência neste bairro para apoiar este problema.",
  community_issue_support_too_fast:
    "Aguarde um instante antes de apoiar de novo.",
  community_issue_support_rate_limit_exceeded:
    "Você apoiou muitos problemas em pouco tempo. Aguarde um minuto.",
  active_profile_required:
    "Selecione um perfil ativo para apoiar este problema.",
  community_issue_not_found: "Este problema não está mais disponível.",
} as const;

export type IssueSupportErrorCode = keyof typeof ISSUE_SUPPORT_ERROR_MESSAGES;

const FALLBACK_MESSAGE = "Não foi possível registrar seu apoio. Tente novamente.";

export function issueSupportErrorMessage(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message: unknown }).message)
        : String(error ?? "");
  for (const code of Object.keys(
    ISSUE_SUPPORT_ERROR_MESSAGES,
  ) as IssueSupportErrorCode[]) {
    if (message.includes(code)) return ISSUE_SUPPORT_ERROR_MESSAGES[code];
  }
  return FALLBACK_MESSAGE;
}
