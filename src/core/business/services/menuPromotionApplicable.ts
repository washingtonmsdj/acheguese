/**
 * Fase 2 de applicable_items: juncao + scope sao a verdade no app.
 *
 * Fase 1 (migration 20261212683000) criou menu_promotion_items e
 * menu_promotions.applicable_scope, mantendo o array applicable_items
 * como cache sincronizado por trigger. Este modulo e o juiz unico da
 * semantica no cliente:
 *
 * - scope 'all'      = vale para todos os itens; juncao precisa estar
 *                      vazia (juncao com linhas + all = divergencia,
 *                      reprova a promocao na leitura, fail-closed);
 * - scope 'selected' = vale somente para os itens da juncao; juncao
 *                      vazia vale para NENHUM item, nunca vira 'all';
 * - scope ausente/invalido reprova: sem scope nao da para distinguir
 *   "todos" de "nenhum", e adivinhar pelo array era o bug legado;
 * - o array legado NAO decide nada aqui: id divergente no cache nao
 *   amplia nem reduz o conjunto da juncao (limpeza e auditoria da
 *   fase 1; a promessa publica e a juncao, sempre mais estreita ou
 *   igual ao cache quando ha id invalido legado).
 *
 * MenuPromotion.applicable_items continua existindo no objeto de
 * dominio como os ids resolvidos da juncao (compatibilidade dos
 * consumidores), sempre acompanhado de applicable_scope.
 */

import type {
  MenuPromotion,
  MenuPromotionApplicableScope,
} from "../types/gastronomyMenu";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MenuPromotionJoinRow {
  menu_item_id: unknown;
}

export type MenuPromotionRowWithItems = Omit<
  MenuPromotion,
  "applicable_items" | "applicable_scope"
> & {
  applicable_scope?: unknown;
  applicable_items?: unknown;
  menu_promotion_items?: unknown;
};

export function isApplicableScope(
  value: unknown,
): value is MenuPromotionApplicableScope {
  return value === "all" || value === "selected";
}

/** Ids da juncao normalizados; null se qualquer linha for invalida. */
export function normalizeJoinItemIds(rows: unknown): string[] | null {
  if (rows === undefined || rows === null) return [];
  if (!Array.isArray(rows)) return null;
  const ids = new Set<string>();
  for (const row of rows) {
    const id =
      row !== null && typeof row === "object"
        ? (row as MenuPromotionJoinRow).menu_item_id
        : undefined;
    if (typeof id !== "string" || !UUID_RE.test(id)) return null;
    ids.add(id.toLowerCase());
  }
  return [...ids].sort();
}

/**
 * Linha do banco (com embed da juncao) -> dominio. Null = promocao
 * divergente/invalida, fora da leitura publica e da lista do dono
 * (nunca exibida com conjunto adivinhado).
 */
export function mapMenuPromotionRow(
  row: MenuPromotionRowWithItems,
): MenuPromotion | null {
  if (!isApplicableScope(row.applicable_scope)) return null;
  const itemIds = normalizeJoinItemIds(row.menu_promotion_items);
  if (itemIds === null) return null;
  if (row.applicable_scope === "all" && itemIds.length > 0) return null;

  const { menu_promotion_items: _join, applicable_items: _cache, ...rest } =
    row;
  return {
    ...rest,
    applicable_scope: row.applicable_scope,
    applicable_items: itemIds,
  } as MenuPromotion;
}

export function promotionAppliesToItem(
  promotion: Pick<MenuPromotion, "applicable_scope" | "applicable_items">,
  menuItemId: string,
): boolean {
  if (promotion.applicable_scope === "all") return true;
  if (promotion.applicable_scope !== "selected") return false;
  const wanted = menuItemId.toLowerCase();
  return promotion.applicable_items.some(
    (itemId) => itemId.toLowerCase() === wanted,
  );
}

export interface ApplicableItemsSyncPlan {
  /** Scope gravado ANTES de mexer na juncao (estreita primeiro). */
  firstScope: MenuPromotionApplicableScope;
  deleteItemIds: string[];
  insertItemIds: string[];
  /** Scope final; 'all' so depois da juncao esvaziada. */
  finalScope: MenuPromotionApplicableScope;
}

/**
 * Plano de sincronizacao da juncao sem transacao no cliente, em ordem
 * fail-closed: qualquer falha no meio deixa a promocao valendo para
 * um conjunto MENOR ou igual ao pretendido, nunca maior.
 * - destino 'selected': scope vira selected primeiro (se era all,
 *   passa a valer so pela juncao atual), apaga removidos, insere novos;
 * - destino 'all': scope vira selected, esvazia a juncao, e so no
 *   fim scope=all (falha antes = selected vazio = nenhum item).
 */
export function planApplicableItemsSync(params: {
  existingItemIds: readonly string[];
  scope: MenuPromotionApplicableScope;
  desiredItemIds: readonly string[];
}): ApplicableItemsSyncPlan {
  const existing = new Set(params.existingItemIds.map((id) => id.toLowerCase()));
  const desired =
    params.scope === "all"
      ? new Set<string>()
      : new Set(params.desiredItemIds.map((id) => id.toLowerCase()));
  return {
    firstScope: "selected",
    deleteItemIds: [...existing].filter((id) => !desired.has(id)).sort(),
    insertItemIds: [...desired].filter((id) => !existing.has(id)).sort(),
    finalScope: params.scope,
  };
}
