/**
 * Territorial Queries - SSOT v2.0
 *
 * Funções de leitura para gestão territorial
 */
import { logger } from '@/shared/utils/logger';
import {
  resolveSupabaseFunctionErrorMessage,
  supabase,
} from '@/integrations/supabase';
import type { TerritoryNode, TerritoryTreeData } from './types';

const INVALID_RESPONSE = 'Resposta inválida da edge function territorial-get-tree';

const NODE_TYPES = new Set([
  'country',
  'state',
  'city',
  'neighborhood',
  'district',
  'group',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Texto provado: string não-branca, nunca o literal de um cast quebrado. */
function provenText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return null;
  return trimmed;
}

function provenIdList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    const id = provenText(item);
    if (!id || seen.has(id)) return null;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * Nó territorial só entra na árvore com identidade, tipo e flags provados.
 * Payload malformado é erro — nunca nó inventado nem árvore truncada.
 */
function parseNode(value: unknown, depth: number): TerritoryNode | null {
  if (!isPlainObject(value) || depth > 16) return null;

  const id = provenText(value.id);
  const name = provenText(value.name);
  const slug = provenText(value.slug);
  const status = provenText(value.status);
  if (!id || !name || !slug || !status) return null;
  if (typeof value.type !== 'string' || !NODE_TYPES.has(value.type)) return null;
  if (
    typeof value.is_selector_active !== 'boolean' ||
    typeof value.is_landing_enabled !== 'boolean' ||
    typeof value.is_navigable !== 'boolean'
  ) {
    return null;
  }

  let parentId: string | null;
  if (value.parent_id === null) {
    parentId = null;
  } else {
    parentId = provenText(value.parent_id);
    if (!parentId || parentId === id) return null;
  }

  const node: TerritoryNode = {
    id,
    name,
    slug,
    type: value.type as TerritoryNode['type'],
    parent_id: parentId,
    status,
    is_selector_active: value.is_selector_active,
    is_landing_enabled: value.is_landing_enabled,
    is_navigable: value.is_navigable,
  };

  if (value.geographic_path !== undefined) {
    const path = provenText(value.geographic_path);
    if (!path || !path.startsWith('/') || path.includes('//')) return null;
    node.geographic_path = path;
  }
  if (value.children !== undefined) {
    if (!Array.isArray(value.children)) return null;
    const children: TerritoryNode[] = [];
    for (const child of value.children) {
      const parsed = parseNode(child, depth + 1);
      if (!parsed) return null;
      children.push(parsed);
    }
    node.children = children;
  }
  if (value.member_count !== undefined) {
    if (
      typeof value.member_count !== 'number' ||
      !Number.isInteger(value.member_count) ||
      value.member_count < 0
    ) {
      return null;
    }
    node.member_count = value.member_count;
  }
  if (value.anchor_city_name !== undefined) {
    const anchor = provenText(value.anchor_city_name);
    if (!anchor) return null;
    node.anchor_city_name = anchor;
  }
  if (value.member_ids !== undefined) {
    const memberIds = provenIdList(value.member_ids);
    if (!memberIds) return null;
    node.member_ids = memberIds;
  }
  if (value.metadata !== undefined) {
    if (!isPlainObject(value.metadata)) return null;
    node.metadata = value.metadata;
  }

  return node;
}

function parseNodeList(value: unknown, seenIds: Set<string>): TerritoryNode[] | null {
  if (!Array.isArray(value)) return null;
  const nodes: TerritoryNode[] = [];
  for (const item of value) {
    const node = parseNode(item, 0);
    if (!node || seenIds.has(node.id)) return null;
    seenIds.add(node.id);
    nodes.push(node);
  }
  return nodes;
}

/**
 * Buscar dataset administrativo completo de territórios (locations + groups).
 *
 * A Edge transporta memberships como objeto JSON; o SSOT de domínio expõe Map
 * para os consumidores React. Qualquer parte não provada do payload rejeita a
 * leitura inteira: membership malformada nunca é descartada em silêncio
 * afirmando uma árvore completa, e `groupMembers` ausente nunca vira
 * "nenhum grupo tem membros".
 */
export async function fetchTerritoryTree(): Promise<TerritoryTreeData> {
  try {
    const { data, error } = await supabase.functions.invoke<unknown>(
      'territorial-get-tree',
    );

    if (error) {
      const message =
        (await resolveSupabaseFunctionErrorMessage(error)) ??
        'Falha ao consultar a árvore territorial';
      throw new Error(`Erro ao buscar árvore territorial: ${message}`);
    }

    if (!isPlainObject(data)) {
      throw new Error(INVALID_RESPONSE);
    }

    const seenIds = new Set<string>();
    const locations = parseNodeList(data.locations, seenIds);
    const groups = parseNodeList(data.groups, seenIds);
    if (!locations || !groups || !isPlainObject(data.groupMembers)) {
      throw new Error(INVALID_RESPONSE);
    }

    const locationIds = new Set(locations.map((loc) => loc.id));
    const groupIds = new Set(groups.map((grp) => grp.id));
    const groupMembers = new Map<string, string[]>();
    for (const [rawGroupId, rawMembers] of Object.entries(data.groupMembers)) {
      const groupId = provenText(rawGroupId);
      const members = provenIdList(rawMembers);
      if (
        !groupId ||
        !groupIds.has(groupId) ||
        groupMembers.has(groupId) ||
        !members ||
        members.some((memberId) => !locationIds.has(memberId))
      ) {
        throw new Error(INVALID_RESPONSE);
      }
      groupMembers.set(groupId, members);
    }

    return { locations, groups, groupMembers };
  } catch (error) {
    logger.error('territorial.queries.fetchTerritoryTree', error);
    throw error;
  }
}
