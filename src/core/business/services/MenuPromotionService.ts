/**
 * MenuPromotionService — writer owner-facing de `menu_promotions`.
 *
 * Antes nao havia writer: tipos de criacao existiam sem servico e a
 * escrita so acontecia direto na API. Este servico e o caminho
 * canonico: valida pelo juiz menuPromotionWrite, confere que cada
 * applicable_item pertence ao negocio e nunca devolve sucesso falso
 * (update/delete conferem linha afetada, mesmo padrao do
 * MenuService: RLS filtrando devolve error=null).
 *
 * Fase 2 de applicable_items: a escrita vai para a juncao
 * menu_promotion_items + applicable_scope, nunca para o array-cache
 * (sincronizado por trigger da fase 1). Sem transacao no cliente, a
 * ordem e fail-closed (planApplicableItemsSync): cria INATIVA,
 * sincroniza a juncao e so entao ativa; no update estreita o scope
 * antes de mexer na juncao e 'all' so entra com a juncao vazia.
 * Falha no meio deixa conjunto menor/igual ao pretendido, e o erro
 * e devolvido — nunca sucesso parcial silencioso. Exige a migration
 * da fase 1 aplicada antes do deploy deste writer.
 *
 * Autorizacao continua sendo a RLS ("Owners manage own promotions",
 * can_manage_profile): o servico nao concede acesso, so nao grava
 * lixo de quem ja tem acesso. Resumo de plataforma segue no
 * AdminGastronomyService.
 */

import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { extractErrorMessage } from "@/shared/utils/friendlyError";
import { MENU_PROMOTION_MAX_LIST } from "../types/gastronomyMenu";
import type {
  CreateMenuPromotionInput,
  MenuPromotion,
  UpdateMenuPromotionInput,
} from "../types/gastronomyMenu";
import type { ServiceResult } from "./MenuService";
import {
  normalizeCreateMenuPromotion,
  normalizeUpdateMenuPromotion,
  toMenuPromotionUpdatePatch,
  type NormalizedMenuPromotionWrite,
} from "./menuPromotionWrite";
import {
  mapMenuPromotionRow,
  planApplicableItemsSync,
  type MenuPromotionRowWithItems,
} from "./menuPromotionApplicable";

type QueryResult<T> = Promise<{
  data: T;
  error: { code?: string; message?: string } | null;
}>;

interface QueryBuilder<TRow> {
  select(columns?: string): QueryBuilder<TRow>;
  insert(values: unknown): QueryBuilder<TRow>;
  update(values: unknown): QueryBuilder<TRow>;
  delete(): QueryBuilder<TRow>;
  eq(column: string, value: unknown): QueryBuilder<TRow>;
  in(column: string, values: readonly unknown[]): QueryBuilder<TRow>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<TRow>;
  limit(count: number): QueryBuilder<TRow>;
  maybeSingle(): QueryResult<TRow | null>;
  single(): QueryResult<TRow>;
  then<TResult1, TResult2 = never>(
    onfulfilled?: ((value: {
      data: TRow[];
      error: { code?: string; message?: string } | null;
    }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2>;
}

interface PromotionDbClient {
  from<TRow>(table: string): QueryBuilder<TRow>;
}

const db = supabase as unknown as PromotionDbClient;

const PROMOTION_SELECT =
  "id, business_id, title, description, discount_type, discount_value, rules, applicable_scope, valid_from, valid_until, is_active, created_at, updated_at, menu_promotion_items(menu_item_id)";

/**
 * Todo applicable_item precisa ser item de cardapio DESTE negocio
 * (menu_items -> menu_categories -> menus.business_id). Item
 * inexistente ou de outro negocio reprova a escrita inteira.
 */
async function assertApplicableItemsBelongToBusiness(
  write: NormalizedMenuPromotionWrite,
): Promise<string | null> {
  if (write.applicable_items.length === 0) return null;

  const { data: menus, error: menusError } = await db
    .from<{ id: string }>("menus")
    .select("id")
    .eq("business_id", write.business_id);
  if (menusError || !Array.isArray(menus) || menus.length === 0) {
    return "Itens aplicaveis nao conferem com o cardapio do negocio.";
  }

  const { data: categories, error: categoriesError } = await db
    .from<{ id: string }>("menu_categories")
    .select("id")
    .in("menu_id", menus.map((menu) => menu.id));
  if (categoriesError || !Array.isArray(categories) || categories.length === 0) {
    return "Itens aplicaveis nao conferem com o cardapio do negocio.";
  }

  const { data: items, error: itemsError } = await db
    .from<{ id: string }>("menu_items")
    .select("id")
    .in("id", write.applicable_items)
    .in("category_id", categories.map((category) => category.id));
  if (itemsError || !Array.isArray(items)) {
    return "Itens aplicaveis nao conferem com o cardapio do negocio.";
  }

  const found = new Set(items.map((item) => item.id.toLowerCase()));
  return write.applicable_items.every((itemId) => found.has(itemId))
    ? null
    : "Itens aplicaveis nao conferem com o cardapio do negocio.";
}

async function fetchPromotion(
  promotionId: string,
): Promise<{ data: MenuPromotion | null; error: string | null }> {
  const { data, error } = await db
    .from<MenuPromotionRowWithItems>("menu_promotions")
    .select(PROMOTION_SELECT)
    .eq("id", promotionId)
    .maybeSingle();
  if (error) return { data: null, error: error.message ?? "Erro ao buscar promocao." };
  if (!data) return { data: null, error: null };
  const mapped = mapMenuPromotionRow(data);
  if (!mapped) {
    return {
      data: null,
      error:
        "Promocao com escopo/itens divergentes; audite applicable_items antes de editar.",
    };
  }
  return { data: mapped, error: null };
}

/** Sincroniza a juncao na ordem fail-closed do plano. */
async function syncApplicableItems(
  promotionId: string,
  existingItemIds: readonly string[],
  write: NormalizedMenuPromotionWrite,
): Promise<string | null> {
  const plan = planApplicableItemsSync({
    existingItemIds,
    scope: write.applicable_scope,
    desiredItemIds: write.applicable_items,
  });

  if (plan.deleteItemIds.length > 0) {
    const { data, error } = await db
      .from<{ menu_item_id: string }>("menu_promotion_items")
      .delete()
      .eq("promotion_id", promotionId)
      .in("menu_item_id", plan.deleteItemIds)
      .select("menu_item_id");
    if (error || !Array.isArray(data) || data.length !== plan.deleteItemIds.length) {
      return "Erro ao remover itens aplicaveis da promocao.";
    }
  }

  if (plan.insertItemIds.length > 0) {
    const { data, error } = await db
      .from<{ menu_item_id: string }>("menu_promotion_items")
      .insert(
        plan.insertItemIds.map((menuItemId) => ({
          promotion_id: promotionId,
          menu_item_id: menuItemId,
        })),
      )
      .select("menu_item_id");
    if (error || !Array.isArray(data) || data.length !== plan.insertItemIds.length) {
      return "Erro ao gravar itens aplicaveis da promocao.";
    }
  }

  return null;
}

export const MenuPromotionService = {
  /**
   * Lista do dono/admin do negocio: inclui inativas e fora da janela.
   * Nunca parcial silenciosa: promocao divergente, resposta sem linhas
   * validas ou teto estourado viram erro (mesma postura do
   * fetchPromotion) — o gestor nao pode concluir que uma promocao nao
   * existe so porque ela sumiu da lista.
   */
  async listByBusiness(
    businessId: string,
  ): Promise<ServiceResult<MenuPromotion[]>> {
    try {
      const { data, error } = await db
        .from<MenuPromotionRowWithItems>("menu_promotions")
        .select(PROMOTION_SELECT)
        .eq("business_id", businessId)
        .order("valid_from", { ascending: false })
        .order("id", { ascending: true })
        // Sentinela MAX+1: sem ela, cortar no teto e indistinguivel
        // de lista completa com exatamente MAX promocoes.
        .limit(MENU_PROMOTION_MAX_LIST + 1);
      if (error) {
        logger.error("[MenuPromotionService] listByBusiness error", error);
        return { data: null, error: error.message ?? "Erro ao listar promocoes." };
      }
      if (!Array.isArray(data)) {
        logger.error("[MenuPromotionService] listByBusiness sem linhas", {
          businessId,
        });
        return { data: null, error: "Erro ao listar promocoes." };
      }
      if (data.length > MENU_PROMOTION_MAX_LIST) {
        return {
          data: null,
          error: `Limite de ${MENU_PROMOTION_MAX_LIST} promocoes por listagem excedido; exclua promocoes antigas para voltar a listar.`,
        };
      }
      const mapped = data
        .map(mapMenuPromotionRow)
        .filter((promotion): promotion is MenuPromotion => promotion !== null);
      if (mapped.length !== data.length) {
        logger.error(
          "[MenuPromotionService] promocoes divergentes na lista",
          { businessId, divergentes: data.length - mapped.length },
        );
        return {
          data: null,
          error:
            "Promocoes com escopo/itens divergentes; audite applicable_items antes de editar.",
        };
      }
      return { data: mapped, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async create(
    input: CreateMenuPromotionInput,
  ): Promise<ServiceResult<MenuPromotion>> {
    try {
      const normalized = normalizeCreateMenuPromotion(input);
      if (!normalized.ok) return { data: null, error: "error" in normalized ? normalized.error : "Promocao invalida." };

      const itemsError = await assertApplicableItemsBelongToBusiness(normalized.value);
      if (itemsError) return { data: null, error: itemsError };

      const { applicable_items: _items, ...row } = normalized.value;
      // Nasce inativa e em scope selected (nenhum item) ate a juncao
      // estar gravada; ativacao/scope final sao o ultimo passo.
      const { data: created, error } = await db
        .from<{ id: string }>("menu_promotions")
        .insert({ ...row, applicable_scope: "selected", is_active: false })
        .select("id")
        .single();
      if (error || !created) {
        logger.error("[MenuPromotionService] create error", error);
        return { data: null, error: error?.message ?? "Erro ao criar promocao." };
      }

      const syncError = await syncApplicableItems(created.id, [], normalized.value);
      if (syncError) return { data: null, error: syncError };

      const { data: finalized, error: finalizeError } = await db
        .from<{ id: string }>("menu_promotions")
        .update({
          applicable_scope: normalized.value.applicable_scope,
          is_active: normalized.value.is_active,
        })
        .eq("id", created.id)
        .select("id")
        .maybeSingle();
      if (finalizeError || !finalized) {
        return { data: null, error: "Erro ao finalizar promocao criada inativa." };
      }

      const fetched = await fetchPromotion(created.id);
      if (fetched.error || !fetched.data) {
        return { data: null, error: fetched.error ?? "Erro ao reler promocao criada." };
      }
      return { data: fetched.data, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async update(
    promotionId: string,
    input: UpdateMenuPromotionInput,
  ): Promise<ServiceResult<MenuPromotion>> {
    try {
      const fetchedExisting = await fetchPromotion(promotionId);
      if (fetchedExisting.error) {
        return { data: null, error: fetchedExisting.error };
      }
      const existing = fetchedExisting.data;
      if (!existing) {
        return { data: null, error: "Promocao nao encontrada ou sem permissao." };
      }

      const normalized = normalizeUpdateMenuPromotion(existing, input);
      if (!normalized.ok) return { data: null, error: "error" in normalized ? normalized.error : "Promocao invalida." };

      const itemsError = await assertApplicableItemsBelongToBusiness(normalized.value);
      if (itemsError) return { data: null, error: itemsError };

      const patch = toMenuPromotionUpdatePatch(normalized.value);
      // Estreita primeiro: scope selected com a juncao atual vale
      // para conjunto menor/igual; 'all' so depois de esvaziar.
      const { data: narrowed, error } = await db
        .from<{ id: string }>("menu_promotions")
        .update({ ...patch, applicable_scope: "selected" })
        .eq("id", promotionId)
        .select("id")
        .maybeSingle();
      if (error) {
        logger.error("[MenuPromotionService] update error", error);
        return { data: null, error: error.message ?? "Erro ao atualizar promocao." };
      }
      if (!narrowed) {
        return { data: null, error: "Promocao nao encontrada ou sem permissao." };
      }

      const syncError = await syncApplicableItems(
        promotionId,
        existing.applicable_items,
        normalized.value,
      );
      if (syncError) return { data: null, error: syncError };

      if (normalized.value.applicable_scope === "all") {
        const { data: widened, error: widenError } = await db
          .from<{ id: string }>("menu_promotions")
          .update({ applicable_scope: "all" })
          .eq("id", promotionId)
          .select("id")
          .maybeSingle();
        if (widenError || !widened) {
          return {
            data: null,
            error: "Promocao ficou em escopo selected sem itens; tente novamente.",
          };
        }
      }

      const fetched = await fetchPromotion(promotionId);
      if (fetched.error || !fetched.data) {
        return { data: null, error: fetched.error ?? "Erro ao reler promocao." };
      }
      return { data: fetched.data, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async delete(promotionId: string): Promise<ServiceResult<boolean>> {
    try {
      // Sem .select(), RLS filtrando a linha devolve error=null e nada
      // e apagado — sucesso falso (mesmo padrao do MenuService).
      const { data, error } = await db
        .from<{ id: string }>("menu_promotions")
        .delete()
        .eq("id", promotionId)
        .select("id");
      if (error) {
        logger.error("[MenuPromotionService] delete error", error);
        return { data: null, error: error.message ?? "Erro ao excluir promocao." };
      }
      if (!Array.isArray(data) || data.length === 0) {
        return { data: null, error: "Promocao nao encontrada ou sem permissao para excluir." };
      }
      return { data: true, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },
};
