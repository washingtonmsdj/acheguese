/**
 * Política de entrada em grupo — SSOT do cliente.
 *
 * Contrato do servidor (trigger + RLS em group_members_new): entrada
 * direta só existe para `join_policy = 'open'`; 'approval' e 'invite'
 * são sempre recusados com `group_is_not_open_for_direct_join` e não há
 * fluxo de solicitação/convite no cliente. A UI não pode prometer
 * "Solicitar entrada"/"Entrar" nesses grupos: mostra o estado real e
 * não dispara a escrita condenada.
 */

export interface GroupJoinAction {
  canJoinDirectly: boolean;
  buttonLabel: string;
  blockedMessage: string | null;
}

export function resolveGroupJoinAction(
  joinPolicy: string | null | undefined,
): GroupJoinAction {
  switch (joinPolicy) {
    case "open":
      return {
        canJoinDirectly: true,
        buttonLabel: "Entrar no grupo",
        blockedMessage: null,
      };
    case "approval":
      return {
        canJoinDirectly: false,
        buttonLabel: "Entrada por aprovação",
        blockedMessage:
          "Este grupo exige aprovação de um administrador para novos membros.",
      };
    case "invite":
      return {
        canJoinDirectly: false,
        buttonLabel: "Somente por convite",
        blockedMessage: "Este grupo só aceita novos membros por convite.",
      };
    default:
      // Política ausente/desconhecida: fail-closed, sem prometer entrada.
      return {
        canJoinDirectly: false,
        buttonLabel: "Entrada indisponível",
        blockedMessage:
          "Não foi possível confirmar como entrar neste grupo agora.",
      };
  }
}

const JOIN_ERROR_MESSAGES: Record<string, string> = {
  group_is_not_open_for_direct_join:
    "Este grupo não aceita entrada direta: novos membros entram por aprovação ou convite.",
  verified_residence_required:
    "Confirme sua residência neste bairro antes de entrar no grupo.",
  group_join_rate_limit_exceeded:
    "Você entrou em muitos grupos nas últimas 24 horas. Aguarde um pouco e tente novamente.",
  active_profile_required:
    "Selecione um perfil ativo antes de entrar no grupo.",
};

/** Traduz a recusa do servidor; código cru nunca chega ao toast. */
export function friendlyGroupJoinError(error: unknown): string {
  const message =
    typeof error === "string"
      ? error
      : error && typeof error === "object" && "message" in error
        ? String((error as { message?: unknown }).message ?? "")
        : "";
  for (const [code, friendly] of Object.entries(JOIN_ERROR_MESSAGES)) {
    if (message.includes(code)) return friendly;
  }
  return "Erro ao entrar no grupo. Tente novamente.";
}
