/**
 * groupMemberVisibility — juiz único de quem vê quantidade/lista de
 * membros de um grupo, a partir da política persistida
 * `member_visibility` (conjunto fechado do portão de criação:
 * 'public' | 'members' | 'members_count_public' | 'hidden'; os rótulos
 * do painel Info declaram a semântica: lista pública / visível para
 * membros / mostra apenas quantidade / oculto).
 *
 * - public: quantidade e lista para qualquer um;
 * - members_count_public: quantidade para qualquer um, lista só membro;
 * - members: quantidade e lista só para membro;
 * - hidden: nada para não-membro (membro continua vendo — sem isso a
 *   moderação do próprio grupo fica impossível);
 * - ausente/vazio: default do contrato de criação
 *   (members_count_public); valor desconhecido: fail-closed para
 *   não-membro, membro continua vendo.
 */
export interface GroupMemberVisibilityView {
  canViewCount: boolean;
  canViewList: boolean;
}

export function resolveGroupMemberVisibility(
  memberVisibility: string | null | undefined,
  isMember: boolean,
): GroupMemberVisibilityView {
  if (isMember) return { canViewCount: true, canViewList: true };

  switch (memberVisibility) {
    case "public":
      return { canViewCount: true, canViewList: true };
    case null:
    case undefined:
    case "":
    case "members_count_public":
      return { canViewCount: true, canViewList: false };
    default:
      // "members", "hidden" e qualquer valor fora do conjunto fechado.
      return { canViewCount: false, canViewList: false };
  }
}
