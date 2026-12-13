import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import {
  buildMenuReadinessByBusiness,
  buildProvenanceCapturePayload,
  buildRecaptureQueue,
  metadataWithFactProvenance,
  parseProvenance,
  provenanceFromFactRows,
  provenanceVerdict,
  type DataProvenance,
  type MenuReadinessEntry,
  type MenuReadinessItem,
  type ProvenanceVerdict,
  type RecaptureQueueEntry,
} from "@/core/business/dataProvenance";

/**
 * Proveniência da empresa: a evidência canônica por campo vive em
 * `business_profile_fact_provenance` e só é lida via RPC (RLS libera
 * gestor do perfil e admin; a fila de recaptura é só admin). Este serviço
 * é a ponte RPC -> contrato puro (`dataProvenance`), sem regra duplicada:
 * veredito e prioridade saem de `buildRecaptureQueue`.
 */

export interface BusinessProvenanceProfile {
  businessId: string;
  provenance: DataProvenance;
  verdict: ProvenanceVerdict;
}

interface RecaptureRpcRow {
  business_id: string;
  profile_id: string;
  business_name: string | null;
  is_verified: boolean;
  metadata: unknown;
  updated_at: string | null;
  fact_sources: unknown;
}

function provenanceErrorMessage(message: string): string {
  if (message.includes("owner_confirmation_not_authorized")) {
    return "Somente o dono do perfil pode registrar a confirmacao do dono.";
  }
  if (message.includes("not_authorized")) {
    return "Voce nao tem permissao para ver a proveniencia desta empresa.";
  }
  if (
    message.includes("list_business_provenance_recapture_queue") ||
    message.includes("get_business_profile_provenance") ||
    message.includes("record_business_provenance_capture") ||
    message.includes("PGRST202")
  ) {
    return "Fila de recaptura indisponivel: a migracao de proveniencia ainda nao foi aplicada.";
  }
  if (message.includes("record_menu_item_provenance_capture")) {
    return "Registro de fonte do item indisponivel: a migracao de proveniencia ainda nao foi aplicada.";
  }
  if (message.includes("invalid_menu_item_provenance")) {
    return "Fonte invalida: confira URL https, metodo e data de captura.";
  }
  if (message.includes("invalid_business_provenance")) {
    return "Fonte invalida: confira URL https, metodo e data de captura.";
  }
  return "Nao foi possivel carregar a proveniencia.";
}

export interface RecordCaptureResult {
  /** Fatos novos gravados (repetir a mesma fonte não duplica). */
  recorded: number;
  /** Fontes no metadata.provenance depois da fusão. */
  totalSources: number;
  verdict: ProvenanceVerdict;
}

export const BusinessProvenanceService = {
  /** Proveniência canônica de um perfil de empresa (gestor ou admin). */
  async getProfileProvenance(
    businessId: string,
    now: Date = new Date(),
  ): Promise<BusinessProvenanceProfile> {
    const { data, error } = await supabase.rpc(
      "get_business_profile_provenance",
      { p_business_id: businessId },
    );
    if (error) {
      logger.error("[BusinessProvenanceService] getProfileProvenance failed:", error);
      throw new Error(provenanceErrorMessage(error.message));
    }
    const provenance = provenanceFromFactRows(data ?? [], now);
    return {
      businessId,
      provenance,
      verdict: provenanceVerdict(provenance, now),
    };
  },

  /**
   * Fila de recaptura (admin): candidatos vêm da RPC já com metadata e
   * fatos canônicos; quem está verificado sai, o resto ordena por urgência.
   */
  async listRecaptureQueue(
    limit = 100,
    now: Date = new Date(),
  ): Promise<RecaptureQueueEntry[]> {
    const { data, error } = await supabase.rpc(
      "list_business_provenance_recapture_queue",
      { p_limit: limit },
    );
    if (error) {
      logger.error("[BusinessProvenanceService] listRecaptureQueue failed:", error);
      throw new Error(provenanceErrorMessage(error.message));
    }
    const rows = (data ?? []) as unknown as RecaptureRpcRow[];
    return buildRecaptureQueue(
      rows.map((row) => ({
        id: row.business_id,
        name: row.business_name,
        isVerified: row.is_verified,
        metadata: metadataWithFactProvenance(row.metadata, row.fact_sources, now),
        updatedAt: row.updated_at,
      })),
      now,
    );
  },

  /**
   * Grava fontes da captação/recaptura: valida pelo contrato puro antes
   * (fonte inválida nem sai do app), a RPC revalida no servidor, grava o
   * fato canônico idempotente e funde metadata.provenance. Devolve o
   * veredito novo pra fila/selo reagirem sem recarregar tudo.
   */
  async recordCaptureSources(
    businessId: string,
    sources: unknown,
    now: Date = new Date(),
  ): Promise<RecordCaptureResult> {
    const payload = buildProvenanceCapturePayload(sources, now);
    if (payload.length === 0) {
      throw new Error(
        "Nenhuma fonte valida: informe URL https, metodo e data de captura.",
      );
    }
    const { data, error } = await supabase.rpc(
      "record_business_provenance_capture",
      { p_business_id: businessId, p_sources: payload },
    );
    if (error) {
      logger.error("[BusinessProvenanceService] recordCaptureSources failed:", error);
      throw new Error(provenanceErrorMessage(error.message));
    }
    const row = Array.isArray(data) ? data[0] : data;
    const profile = await this.getProfileProvenance(businessId, now);
    return {
      recorded: row?.recorded ?? 0,
      totalSources: row?.total_sources ?? payload.length,
      verdict: profile.verdict,
    };
  },

  /**
   * Gate do primeiro cardápio real por restaurante (admin): menus ativos
   * -> categorias -> itens, nome via business_data. Sem RPC nova: leitura
   * nas tabelas públicas do cardápio, veredito no contrato puro. Erro de
   * leitura sobe honesto (não vira lista vazia fingindo "nenhum pronto").
   */
  async listMenuReadiness(
    limit = 100,
    now: Date = new Date(),
  ): Promise<MenuReadinessEntry[]> {
    const { data: menus, error: menusError } = await supabase
      .from("menus")
      .select("id,business_id")
      .eq("is_active", true)
      .limit(500);
    if (menusError) {
      logger.error("[BusinessProvenanceService] listMenuReadiness menus failed:", menusError);
      throw new Error("Nao foi possivel carregar os cardapios para o gate.");
    }
    const menuRows = (menus ?? []) as { id: string; business_id: string }[];
    if (menuRows.length === 0) return [];

    const businessIds = [...new Set(menuRows.map((menu) => menu.business_id))];
    const [{ data: businesses, error: businessesError }, { data: categories, error: categoriesError }] =
      await Promise.all([
        supabase
          .from("business_data")
          .select("id,business_name")
          .in("id", businessIds),
        supabase
          .from("menu_categories")
          .select("id,menu_id")
          .in("menu_id", menuRows.map((menu) => menu.id)),
      ]);
    if (businessesError || categoriesError) {
      logger.error(
        "[BusinessProvenanceService] listMenuReadiness lookup failed:",
        businessesError ?? categoriesError,
      );
      throw new Error("Nao foi possivel carregar os cardapios para o gate.");
    }
    const nameByBusiness = new Map(
      ((businesses ?? []) as { id: string; business_name: string | null }[]).map(
        (business) => [business.id, business.business_name],
      ),
    );
    const businessByMenu = new Map(menuRows.map((menu) => [menu.id, menu.business_id]));
    const categoryRows = (categories ?? []) as { id: string; menu_id: string }[];
    const businessByCategory = new Map(
      categoryRows.map((category) => [category.id, businessByMenu.get(category.menu_id)]),
    );

    const itemsByBusiness = new Map<string, MenuReadinessItem[]>(
      businessIds.map((id) => [id, []]),
    );
    if (categoryRows.length > 0) {
      const { data: items, error: itemsError } = await supabase
        .from("menu_items")
        .select("id,name,category_id,is_available,metadata")
        .in("category_id", categoryRows.map((category) => category.id))
        .limit(5000);
      if (itemsError) {
        logger.error("[BusinessProvenanceService] listMenuReadiness items failed:", itemsError);
        throw new Error("Nao foi possivel carregar os cardapios para o gate.");
      }
      for (const item of (items ?? []) as {
        id: string;
        name: string | null;
        category_id: string;
        is_available: boolean | null;
        metadata: unknown;
      }[]) {
        const businessId = businessByCategory.get(item.category_id);
        if (businessId) {
          itemsByBusiness.get(businessId)?.push({
            id: item.id,
            name: item.name,
            is_available: item.is_available,
            metadata: item.metadata,
          });
        }
      }
    }

    return buildMenuReadinessByBusiness(
      businessIds.map((businessId) => ({
        businessId,
        businessName: nameByBusiness.get(businessId) ?? null,
        items: itemsByBusiness.get(businessId) ?? [],
      })),
      now,
    ).slice(0, Math.max(1, Math.min(limit, 500)));
  },

  /**
   * Registra fonte direto no item a partir do gate do primeiro
   * cardapio real: mesma barreira da captura da empresa (fonte
   * invalida nem sai do app, RPC revalida e funde
   * metadata.provenance). Devolve o veredito novo do item pra tela
   * dizer se o preco fechou como confirmado.
   */
  async recordMenuItemCaptureSources(
    menuItemId: string,
    sources: unknown,
    now: Date = new Date(),
  ): Promise<{ totalSources: number; verdict: ProvenanceVerdict }> {
    const payload = buildProvenanceCapturePayload(sources, now);
    if (payload.length === 0) {
      throw new Error(
        "Nenhuma fonte valida: informe URL https, metodo e data de captura.",
      );
    }
    const { data, error } = await supabase.rpc(
      "record_menu_item_provenance_capture",
      { p_menu_item_id: menuItemId, p_sources: payload },
    );
    if (error) {
      logger.error(
        "[BusinessProvenanceService] recordMenuItemCaptureSources failed:",
        error,
      );
      throw new Error(provenanceErrorMessage(error.message));
    }
    const row = Array.isArray(data) ? data[0] : data;
    const provenance = parseProvenance({ sources: row?.sources ?? [] }, now);
    return {
      totalSources: row?.total_sources ?? provenance.sources.length,
      verdict: provenanceVerdict(provenance, now),
    };
  },
};
