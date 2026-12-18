/**
 * Fluxo honesto de convite de membro/Gestor (client-only, sem migration).
 *
 * Bloqueio de servidor declarado: a API existente
 * (`inviteMemberByEmail` -> RPC `profile_invite_member_by_email`) concede
 * acesso IMEDIATO a conta já cadastrada — não há convite pendente, aceite,
 * recusa nem expiração, e sucesso x erro ainda distinguem e-mail cadastrado
 * de não cadastrado no servidor. O cliente NÃO pode criar aceite nem fechar
 * esse oráculo sozinho; isso exige a migration do cartão
 * `convite-gestor-aceite` (pós-#660). Até lá, este módulo garante o que o
 * cliente pode garantir: menor privilégio por padrão, confirmação explícita
 * de que não há aceite, nenhuma troca silenciosa de papel de quem já está
 * na equipe e nenhum texto cru do servidor vazando existência de conta.
 */
import type { ProfileRole } from "./types";

export type InviteRole = Exclude<ProfileRole, "owner">;

/** Menor privilégio: Gestor é escolha explícita, nunca o padrão. */
export const DEFAULT_INVITE_ROLE: InviteRole = "member";

export const INVITE_ROLE_LABEL: Record<InviteRole, string> = {
  member: "Membro",
  admin: "Gestor",
};

export function normalizeInviteEmail(email: string): string {
  return email.trim().toLowerCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidInviteEmail(email: string): boolean {
  return EMAIL_RE.test(normalizeInviteEmail(email));
}

/**
 * Quem já está na equipe não é "reconvidado": o RPC atual trocaria o papel
 * (e reativaria vínculo removido) sem aviso. Papel se muda na lista, à vista.
 */
export function findExistingMemberByEmail<T extends { email?: string | null }>(
  members: readonly T[],
  email: string,
): T | undefined {
  const target = normalizeInviteEmail(email);
  if (!target) return undefined;
  return members.find(
    (member) => member.email && normalizeInviteEmail(member.email) === target,
  );
}

/** Texto da confirmação: diz a verdade — sem aceite, acesso imediato. */
export function buildInviteConfirmation(email: string, role: InviteRole): string {
  const label = INVITE_ROLE_LABEL[role];
  const scope =
    role === "admin"
      ? "Gestor opera o dia a dia deste perfil (não gerencia pessoas e acessos)."
      : "Membro tem vínculo limitado e não administra a Central hoje.";
  return (
    `${normalizeInviteEmail(email)} receberá acesso de ${label} imediatamente, ` +
    `sem precisar aceitar nenhum convite. ${scope} ` +
    `Confira o e-mail letra por letra: se ele pertencer a outra pessoa, ` +
    `o acesso vai para ela.`
  );
}

/**
 * Erro uniforme: nunca repete o texto do servidor ("User not found...",
 * "owner already has full access"), que funciona como oráculo de
 * enumeração de contas. Sucesso x falha no servidor continua distinguível
 * até a migration — limitação declarada no cabeçalho deste arquivo.
 */
export const INVITE_FAILURE_MESSAGE =
  "Não foi possível liberar o acesso. Confira se o e-mail está correto e " +
  "se a pessoa já tem conta no Achegue-se com esse e-mail, e tente de novo.";

export function inviteFailureMessage(): string {
  return INVITE_FAILURE_MESSAGE;
}

/** Sucesso honesto: acesso liberado agora, não "convite enviado/pendente". */
export function inviteSuccessMessage(email: string, role: InviteRole): string {
  return (
    `${normalizeInviteEmail(email)} já tem acesso de ${INVITE_ROLE_LABEL[role]} ` +
    `a este perfil. Avise a pessoa — nenhum convite de aceite foi enviado.`
  );
}
