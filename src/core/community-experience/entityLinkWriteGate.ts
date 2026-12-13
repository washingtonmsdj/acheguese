/**
 * entityLinkWriteGate — portão de escrita do vínculo de entidade com a
 * comunidade (onda 24)
 *
 * Juiz único do que CommunityEntityLinkService.requestCommunityLink
 * grava em `community_entity_links`. Ele roda no serviço ANTES da
 * elegibilidade: sem ele, um entity_id malformado era disparado contra
 * os serviços de elegibilidade de seis domínios (business, event,
 * classified, professional, post, tourist_point), cada um consultando
 * a própria tabela com um id que nunca pode existir, e a recusa voltava
 * com o motivo errado ("not_public"). Os contratos não são inventados:
 * - banco (20260708224334): community_id é UUID com FK pra
 *   territory_communities, entity_id é UUID NOT NULL e
 *   created_by_profile_id é UUID com FK pra profiles — id malformado
 *   só morria no erro cru do Postgres (22P02);
 * - banco (20260708224334): entity_type tem CHECK com o conjunto
 *   fechado ('business','event','classified','professional','post',
 *   'tourist_point'), idêntico ao COMMUNITY_ENTITY_TYPES do módulo
 *   (types.ts) — tipo fora do conjunto nunca casa com o CHECK;
 * - banco (20260708224334): metadata tem CHECK
 *   jsonb_typeof(metadata) = 'object' — lista/texto/número atravessava
 *   o app e morria no erro cru do CHECK. Nenhum contrato declara teto
 *   de tamanho pro metadata desta tabela (não há pg_column_size na
 *   linhagem dela) — o portão julga só o tipo; teto novo seria número
 *   inventado e fica fora. Ausente/null segue a semântica que o
 *   repositório já aplicava (`metadata ?? {}`): vira ausência e o
 *   repositório grava o objeto vazio.
 * link_type/status/priority/aprovação são do servidor: o repositório
 * os fixa dos COMMUNITY_ENTITY_LINK_REQUEST_DEFAULTS e a policy de
 * INSERT exige exatamente esses valores — o input do app nem os
 * carrega e o portão devolve um objeto limpo só com os campos
 * julgados. Elegibilidade (entidade pública, comunidade ativa, autor
 * ativo, membership ativa de quem pede) segue nos serviços de
 * elegibilidade, no trigger e nas policies — o portão julga a forma,
 * não a elegibilidade.
 */

import {
  COMMUNITY_ENTITY_TYPES,
  isPersistedCommunityId,
  type CommunityEntityLinkRequestInput,
  type CommunityEntityType,
} from "@/core/community-experience/types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ENTITY_TYPE_SET: ReadonlySet<string> = new Set(COMMUNITY_ENTITY_TYPES);

export function assertValidEntityLinkCommunityId(raw: unknown): string {
  if (typeof raw !== "string" || !isPersistedCommunityId(raw)) {
    throw new Error("Comunidade do vínculo inválida.");
  }
  return raw;
}

export function sanitizeEntityLinkEntityType(
  raw: unknown,
): CommunityEntityType {
  if (typeof raw !== "string" || !ENTITY_TYPE_SET.has(raw)) {
    throw new Error("Tipo de entidade do vínculo inválido.");
  }
  return raw as CommunityEntityType;
}

export function assertValidEntityLinkEntityId(raw: unknown): string {
  if (typeof raw !== "string" || !UUID_PATTERN.test(raw)) {
    throw new Error("Entidade do vínculo inválida.");
  }
  return raw;
}

export function assertValidEntityLinkCreatorProfileId(raw: unknown): string {
  if (typeof raw !== "string" || !UUID_PATTERN.test(raw)) {
    throw new Error("Perfil autor do vínculo inválido.");
  }
  return raw;
}

/**
 * Metadata julgada: ausente/null volta undefined (o repositório aplica
 * o `?? {}` de sempre); presente precisa ser objeto simples — lista,
 * texto ou número quebrariam o CHECK jsonb_typeof = 'object' do banco.
 */
export function sanitizeEntityLinkMetadata(
  raw: unknown,
): Record<string, unknown> | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Metadados do vínculo inválidos.");
  }
  return raw as Record<string, unknown>;
}

/**
 * Vínculo julgado: devolve um objeto novo só com os campos provados —
 * qualquer chave extra do input (status, link_type, priority…) é
 * descartada aqui, nunca chega à elegibilidade nem ao repositório.
 */
export function sanitizeCommunityEntityLinkRequestInput(
  input: CommunityEntityLinkRequestInput,
): CommunityEntityLinkRequestInput {
  const raw = (input ?? {}) as Record<string, unknown>;
  const metadata = sanitizeEntityLinkMetadata(raw.metadata);
  return {
    communityId: assertValidEntityLinkCommunityId(raw.communityId),
    entityType: sanitizeEntityLinkEntityType(raw.entityType),
    entityId: assertValidEntityLinkEntityId(raw.entityId),
    createdByProfileId: assertValidEntityLinkCreatorProfileId(
      raw.createdByProfileId,
    ),
    ...(metadata !== undefined ? { metadata } : {}),
  };
}
