import type { ProfileMember, ProfileRole } from './types';

/**
 * Estado de acesso de um membro de perfil (Empresa/Gestor).
 *
 * Bloqueio de servidor (sem lane de migration/Edge nesta onda):
 * `private.profile_invite_member_by_email` insere/atualiza
 * `profile_members` com `is_active = true` na hora. Não existe coluna de
 * status, estado "pendente" nem RPC de aceite/recusa do convidado.
 * Portanto o cliente NÃO pode prometer convite pendente nem aceite:
 * convidar concede acesso imediato, e membro sem `is_active === true`
 * não tem acesso (fail-closed), sem ser rotulado de "pendente".
 */
export function hasActiveProfileAccess(
  member: Pick<ProfileMember, 'is_active'>,
): boolean {
  return member.is_active === true;
}

export function profileRoleLabel(role: ProfileRole): string {
  switch (role) {
    case 'owner':
      return 'Proprietário';
    case 'admin':
      return 'Gestor';
    case 'member':
      return 'Membro';
  }
}

/** Texto honesto do resultado do convite: acesso imediato, sem aceite. */
export function immediateAccessGrantMessage(role: ProfileRole): string {
  return (
    `Acesso de ${profileRoleLabel(role)} concedido imediatamente. ` +
    'Não há etapa de aceite: a pessoa já pode operar este perfil.'
  );
}
