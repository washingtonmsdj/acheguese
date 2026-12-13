/**
 * membershipWriteGate — portão de escrita da participação em comunidade
 * (onda 24)
 *
 * Juiz único do que CommunityMembershipService grava em
 * `community_memberships` (requestMembership) e do id que
 * deleteOwnMembership usa. Os contratos não são inventados — são o que
 * o próprio sistema já declara:
 * - banco (20260708215101): community_id é UUID NOT NULL com FK pra
 *   territory_communities e profile_id é UUID NOT NULL com FK pra
 *   profiles — id malformado só morria no erro cru do Postgres (22P02);
 * - banco (20260713123000): no INSERT de usuário comum o trigger
 *   sobrescreve user_id (auth.uid()), role ('member'), status
 *   ('pending'), join_method ('open'), verified_by_residence (false) e
 *   metadata ('{}') — esses campos são do servidor e o input do app
 *   nem os carrega; o portão devolve um objeto limpo só com os dois
 *   ids julgados, então chave extra injetada em runtime (ex.: role
 *   'owner') nunca atravessa a fronteira;
 * - módulo (types.ts): o juiz de community_id é o próprio
 *   isPersistedCommunityId, o mesmo que useCommunityAccess usa pra
 *   decidir que a comunidade é persistida antes de pedir o vínculo.
 * Elegibilidade (perfil ativo do próprio usuário, comunidade não
 * inativa, anti-flood de 10 pedidos/dia) segue no trigger e nas
 * policies do banco — o portão julga a forma, não a elegibilidade.
 * Sem este portão, quem chamasse o serviço direto mandava id
 * malformado pro banco e só via o erro cru (a repository engole o
 * erro e volta null, sem dizer que a forma era inválida).
 */

import {
  isPersistedCommunityId,
  type CommunityMembershipRequestInput,
} from "@/core/community-experience/types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertValidMembershipCommunityId(raw: unknown): string {
  if (typeof raw !== "string" || !isPersistedCommunityId(raw)) {
    throw new Error("Comunidade da participação inválida.");
  }
  return raw;
}

export function assertValidMembershipProfileId(raw: unknown): string {
  if (typeof raw !== "string" || !UUID_PATTERN.test(raw)) {
    throw new Error("Perfil da participação inválido.");
  }
  return raw;
}

export function assertValidCommunityMembershipId(raw: unknown): string {
  if (typeof raw !== "string" || !UUID_PATTERN.test(raw)) {
    throw new Error("Participação inválida.");
  }
  return raw;
}

/**
 * Participação julgada: devolve um objeto novo só com os dois ids
 * provados — qualquer chave extra do input (role, status, user_id…)
 * é descartada aqui, nunca chega ao repositório.
 */
export function sanitizeCommunityMembershipRequestInput(
  input: CommunityMembershipRequestInput,
): CommunityMembershipRequestInput {
  const raw = (input ?? {}) as Record<string, unknown>;
  return {
    communityId: assertValidMembershipCommunityId(raw.communityId),
    profileId: assertValidMembershipProfileId(raw.profileId),
  };
}
