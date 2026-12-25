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

export interface MenuReadinessPage {
  /** Primeiras `limit` entradas na ordem do gate (prontas primeiro). */
  entries: MenuReadinessEntry[];
  /** Restaurantes com cardapio ativo no total, nao so os exibidos. */
  total: number;
  /** Quantos do total ja fecham o gate. */
  readyCount: number;
}

const READINESS_PAGE_SIZE = 1000;
const READINESS_IN_CHUNK = 200;

type ReadinessPageResult = { data: unknown; error: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function requireString(row: Record<string, unknown>, field: string): string {
  const value = row[field];
  if (typeof value !== "string" || !value) {
    throw new Error(`Linha malformada no gate de cardapio: ${field}.`);
  }
  return value;
}

function optionalString(
  row: Record<string, unknown>,
  field: string,
): string | null {
  const value = row[field];
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new Error(`Linha malformada no gate de cardapio: ${field}.`);
  }
  return value;
}

/**
 * Leitura exaustiva anti-teto-1000: pagina com range ate vir pagina
 * curta. Erro ou payload malformado em qualquer pagina sobe — nunca
 * devolve parcial fingindo inventario inteiro.
 */
async function fetchAllReadinessRows(
  fetchPage: (from: number, to: number) => PromiseLike<ReadinessPageResult>,
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += READINESS_PAGE_SIZE) {
    const { data, error } = await fetchPage(
      from,
      from + READINESS_PAGE_SIZE - 1,
    );
    if (error) throw error;
    if (!Array.isArray(data)) {
      throw new Error("Resposta malformada no gate de cardapio.");
    }
    for (const row of data) {
      if (!isRecord(row)) {
        throw new Error("Linha malformada no gate de cardapio.");
      }
      rows.push(row);
    }
    if (data.length < READINESS_PAGE_SIZE) return rows;
  }
}

async function fetchAllReadinessRowsByIds(
  ids: readonly string[],
  fetchChunkPage: (
    chunk: string[],
    from: number,
    to: number,
  ) => PromiseLike<ReadinessPageResult>,
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let start = 0; start < ids.length; start += READINESS_IN_CHUNK) {
    const chunk = ids.slice(start, start + READINESS_IN_CHUNK);
    rows.push(
      ...(await fetchAllReadinessRows((from, to) =>
        fetchChunkPage(chunk, from, to),
      )),
    );
  }
  return rows;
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
   * nas tabelas públicas do cardápio, veredito no contrato puro. Todas as
   * leituras sao exaustivas (range anti-teto-1000, `in` em lotes): antes
   * menus paravam em 500, categorias no teto do PostgREST e itens em
   * 1000 apesar do limit(5000) — restaurante fora do corte sumia da
   * contagem e item cortado rebaixava o veredito em silencio. Erro ou
   * linha malformada em qualquer pagina sobe honesto; `total`/`readyCount`
   * cobrem o inventario inteiro, `entries` e so a janela exibida.
   */
  async listMenuReadiness(
    limit = 100,
    now: Date = new Date(),
  ): Promise<MenuReadinessPage> {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new Error("Limite invalido para o gate de cardapio.");
    }
    try {
      const menuRows = await fetchAllReadinessRows((from, to) =>
        supabase
          .from("menus")
          .select("id,business_id")
          .eq("is_active", true)
          .order("id")
          .range(from, to),
      );
      const menus = menuRows.map((row) => ({
        id: requireString(row, "id"),
        businessId: requireString(row, "business_id"),
      }));
      if (menus.length === 0) return { entries: [], total: 0, readyCount: 0 };

      const businessIds = [...new Set(menus.map((menu) => menu.businessId))];
      const [businessRows, categoryRows] = await Promise.all([
        fetchAllReadinessRowsByIds(businessIds, (chunk, from, to) =>
          supabase
            .from("business_data")
            .select("id,business_name")
            .in("id", chunk)
            .order("id")
            .range(from, to),
        ),
        fetchAllReadinessRowsByIds(
          menus.map((menu) => menu.id),
          (chunk, from, to) =>
            supabase
              .from("menu_categories")
              .select("id,menu_id")
              .in("menu_id", chunk)
              .order("id")
              .range(from, to),
        ),
      ]);
      const nameByBusiness = new Map(
        businessRows.map((row) => [
          requireString(row, "id"),
          optionalString(row, "business_name"),
        ]),
      );
      const businessByMenu = new Map(menus.map((menu) => [menu.id, menu.businessId]));
      const categories = categoryRows.map((row) => ({
        id: requireString(row, "id"),
        menuId: requireString(row, "menu_id"),
      }));
      const businessByCategory = new Map<string, string>();
      for (const category of categories) {
        const businessId = businessByMenu.get(category.menuId);
        if (!businessId) {
          throw new Error("Categoria orfa no gate de cardapio.");
        }
        businessByCategory.set(category.id, businessId);
      }

      const itemsByBusiness = new Map<string, MenuReadinessItem[]>(
        businessIds.map((id) => [id, []]),
      );
      if (categories.length > 0) {
        const itemRows = await fetchAllReadinessRowsByIds(
          categories.map((category) => category.id),
          (chunk, from, to) =>
            supabase
              .from("menu_items")
              .select("id,name,category_id,is_available,metadata")
              .in("category_id", chunk)
              .order("id")
              .range(from, to),
        );
        for (const row of itemRows) {
          const categoryId = requireString(row, "category_id");
          const businessId = businessByCategory.get(categoryId);
          if (!businessId) {
            throw new Error("Item orfao no gate de cardapio.");
          }
          const isAvailable = row.is_available;
          if (
            isAvailable !== null &&
            isAvailable !== undefined &&
            typeof isAvailable !== "boolean"
          ) {
            throw new Error("Linha malformada no gate de cardapio: is_available.");
          }
          itemsByBusiness.get(businessId)?.push({
            id: requireString(row, "id"),
            name: optionalString(row, "name"),
            is_available: (isAvailable ?? null) as boolean | null,
            metadata: row.metadata,
          });
        }
      }

      const all = buildMenuReadinessByBusiness(
        businessIds.map((businessId) => ({
          businessId,
          businessName: nameByBusiness.get(businessId) ?? null,
          items: itemsByBusiness.get(businessId) ?? [],
        })),
        now,
      );
      return {
        entries: all.slice(0, limit),
        total: all.length,
        readyCount: all.filter((entry) => entry.ready).length,
      };
    } catch (error) {
      logger.error("[BusinessProvenanceService] listMenuReadiness failed:", error);
      throw new Error("Nao foi possivel carregar os cardapios para o gate.");
    }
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
