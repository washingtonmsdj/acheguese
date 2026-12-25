import { supabase } from "@/integrations/supabase";
import { fetchAllRows, fetchAllRowsInChunks } from "@/shared/utils/exhaustiveRead";
import type { IAdRepository } from "./IAdRepository";
import type { AdCampaignWithTargets, AdPlacementKey, AdTarget } from "../types";

const CAMPAIGNS_TABLE = "ad_campaigns";
const TARGETS_TABLE = "ad_targets";
const CAMPAIGN_SELECT = [
  "id",
  // Contrato de entrega (types + SponsoredAdCard): dono e origem da
  // campanha. Sem selecionar, owner_business_id/source chegavam
  // undefined e toda campanha parecia sem empresa e sem origem.
  "owner_business_id",
  "advertiser_name",
  "title",
  "description",
  "image_url",
  "cta_label",
  "cta_url",
  "status",
  "review_status",
  "billing_status",
  "source",
  "placement_key",
  "priority",
  "starts_at",
  "ends_at",
  "created_at",
  "updated_at",
].join(",");

type AdCampaignRow = {
  id: string;
  owner_business_id: string | null;
  advertiser_name: string;
  title: string;
  description: string | null;
  image_url: string | null;
  cta_label: string | null;
  cta_url: string | null;
  status: AdCampaignWithTargets["status"];
  review_status: AdCampaignWithTargets["review_status"];
  billing_status: AdCampaignWithTargets["billing_status"];
  source: NonNullable<AdCampaignWithTargets["source"]>;
  placement_key: AdPlacementKey;
  priority: number | null;
  starts_at: string;
  ends_at: string | null;
  created_at: string;
  updated_at: string;
};

type AdTargetRow = {
  campaign_id: string;
  location_id: string;
  target_scope: string;
};

type QueryPayload<T> = {
  data: T[] | null;
  error: { message?: string | null } | null;
};

type QueryBuilder<T> = PromiseLike<QueryPayload<T>> & {
  select(columns: string): QueryBuilder<T>;
  in(column: string, values: readonly string[]): QueryBuilder<T>;
  eq(column: string, value: string): QueryBuilder<T>;
  order(column: string, options: { ascending: boolean }): QueryBuilder<T>;
  range(from: number, to: number): PromiseLike<QueryPayload<T>>;
  maybeSingle(): Promise<{
    data: T | null;
    error: { message?: string | null } | null;
  }>;
};

type AdsDbClient = {
  from(table: typeof CAMPAIGNS_TABLE): QueryBuilder<AdCampaignRow>;
  from(table: typeof TARGETS_TABLE): QueryBuilder<AdTargetRow>;
};

const adsDb = supabase as unknown as AdsDbClient;

function rowToCampaign(row: AdCampaignRow, targets: AdTarget[]): AdCampaignWithTargets {
  return {
    id: row.id,
    owner_business_id: row.owner_business_id,
    advertiser_name: row.advertiser_name,
    title: row.title,
    description: row.description,
    image_url: row.image_url ?? undefined,
    cta_label: row.cta_label ?? undefined,
    cta_url: row.cta_url ?? undefined,
    status: row.status,
    review_status: row.review_status,
    billing_status: row.billing_status,
    source: row.source,
    placement_key: row.placement_key,
    priority: row.priority ?? undefined,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    targets,
  };
}

const AD_TARGET_SCOPES: ReadonlySet<string> = new Set<AdTarget["target_scope"]>([
  "city",
  "district",
  "neighborhood",
]);

function rowToTarget(row: AdTargetRow): AdTarget {
  // Escopo fora do contrato (AdTargetScope/CHECK de ad_targets) e dado
  // desconhecido: inventar "city" entregaria a campanha numa praca que o
  // anunciante nao comprou (ou esconderia a que comprou). Erro explicito,
  // nunca segmentacao inventada nem alvo descartado (descartar todos
  // viraria campanha generica).
  if (!AD_TARGET_SCOPES.has(row.target_scope)) {
    throw new Error(`target_scope desconhecido em ad_targets: ${row.target_scope}`);
  }
  const targetScope = row.target_scope as AdTarget["target_scope"];

  return {
    campaign_id: row.campaign_id,
    location_id: row.location_id,
    target_scope: targetScope,
  };
}


const READ_ERROR_MESSAGE = "Não foi possível carregar os anúncios agora.";

/**
 * Leitura exaustiva fail-closed: erro em qualquer faixa propaga e
 * `data` null sem erro é resposta desconhecida, nunca lista vazia.
 * Sem isso, falha/truncamento ao ler `ad_targets` fazia campanha
 * segmentada parecer genérica e ser entregue para todo mundo.
 */
async function guardPage<T>(
  page: PromiseLike<QueryPayload<T>>,
): Promise<QueryPayload<T>> {
  const { data, error } = await page;
  if (!error && !Array.isArray(data)) {
    return { data: null, error: { message: READ_ERROR_MESSAGE } };
  }
  return { data, error };
}

async function readAllRows<T>(
  buildPage: (from: number, to: number) => PromiseLike<QueryPayload<T>>,
): Promise<T[]> {
  const { data, error } = await fetchAllRows<T>((from, to) => guardPage(buildPage(from, to)));
  if (error) throw new Error(error.message ?? READ_ERROR_MESSAGE);
  return data ?? [];
}

async function readAllRowsInChunks<T>(
  ids: readonly string[],
  buildPage: (chunk: string[], from: number, to: number) => PromiseLike<QueryPayload<T>>,
): Promise<T[]> {
  const { data, error } = await fetchAllRowsInChunks<T, string>(ids, (chunk, from, to) =>
    guardPage(buildPage(chunk, from, to)),
  );
  if (error) throw new Error(error.message ?? READ_ERROR_MESSAGE);
  return data ?? [];
}

/** Ordem total da entrega: prioridade, recência e desempate único. */
function orderCampaigns<T>(query: QueryBuilder<T>): QueryBuilder<T> {
  return query
    .order("priority", { ascending: false })
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false });
}

/** Reordena após leitura em lotes de ids, que quebra a ordem global. */
function sortCampaignRows(rows: AdCampaignRow[]): AdCampaignRow[] {
  return [...rows].sort((a, b) => {
    const priorityA = a.priority ?? Number.POSITIVE_INFINITY;
    const priorityB = b.priority ?? Number.POSITIVE_INFINITY;
    if (priorityA !== priorityB) return priorityB - priorityA;
    if (a.updated_at !== b.updated_at) return a.updated_at < b.updated_at ? 1 : -1;
    if (a.id !== b.id) return a.id < b.id ? 1 : -1;
    return 0;
  });
}

function isCampaignDeliverable(row: AdCampaignRow, nowIso: string): boolean {
  return row.starts_at <= nowIso && (!row.ends_at || row.ends_at > nowIso);
}

export class AdRepositorySupabase implements IAdRepository {
  async findActiveCampaignsByLocationIds(
    placement_key: AdPlacementKey,
    location_ids: string[],
  ): Promise<AdCampaignWithTargets[]> {
    if (location_ids.length === 0) return [];
    const nowIso = new Date().toISOString();

    const targetRows = await readAllRows<AdTargetRow>((from, to) =>
      adsDb
        .from(TARGETS_TABLE)
        .select("campaign_id, location_id, target_scope")
        .in("location_id", location_ids)
        .order("id", { ascending: true })
        .range(from, to),
    );
    if (targetRows.length === 0) return [];

    const campaignIds = [...new Set(targetRows.map((target) => target.campaign_id))];

    const campaignRows = await readAllRowsInChunks<AdCampaignRow>(
      campaignIds,
      (chunk, from, to) =>
        orderCampaigns(
          adsDb
            .from(CAMPAIGNS_TABLE)
            .select(CAMPAIGN_SELECT)
            .in("id", chunk)
            .eq("status", "active")
            .eq("review_status", "approved")
            .in("billing_status", ["authorized", "paid"])
            .eq("placement_key", placement_key),
        ).range(from, to),
    );

    return sortCampaignRows(campaignRows)
      .filter((row) => isCampaignDeliverable(row, nowIso))
      .map((row) => {
        const targets = targetRows
          .filter((target) => target.campaign_id === row.id)
          .map(rowToTarget);
        return rowToCampaign(row, targets);
      });
  }

  async findGenericCampaigns(placement_key: AdPlacementKey): Promise<AdCampaignWithTargets[]> {
    const nowIso = new Date().toISOString();
    const campaignRows = await readAllRows<AdCampaignRow>((from, to) =>
      orderCampaigns(
        adsDb
          .from(CAMPAIGNS_TABLE)
          .select(CAMPAIGN_SELECT)
          .eq("status", "active")
          .eq("review_status", "approved")
          .in("billing_status", ["authorized", "paid"])
          .eq("placement_key", placement_key),
      ).range(from, to),
    );

    const deliverable = campaignRows.filter((row) => isCampaignDeliverable(row, nowIso));
    if (deliverable.length === 0) return [];

    // Genérica é só quem comprovadamente não tem target: se esta
    // leitura falha ou trunca, segmentada vazaria para todo mundo.
    const allTargets = await readAllRowsInChunks<AdTargetRow>(
      deliverable.map((row) => row.id),
      (chunk, from, to) =>
        adsDb
          .from(TARGETS_TABLE)
          .select("campaign_id")
          .in("campaign_id", chunk)
          .order("id", { ascending: true })
          .range(from, to),
    );

    const campaignIdsWithTargets = new Set(allTargets.map((target) => target.campaign_id));

    return deliverable
      .filter((row) => !campaignIdsWithTargets.has(row.id))
      .map((row) => rowToCampaign(row, []));
  }

  async findById(id: string): Promise<AdCampaignWithTargets | null> {
    const { data: row, error } = await adsDb
      .from(CAMPAIGNS_TABLE)
      .select(CAMPAIGN_SELECT)
      .eq("id", id)
      .eq("status", "active")
      .eq("review_status", "approved")
      .in("billing_status", ["authorized", "paid"])
      .maybeSingle();

    if (error) throw new Error(error.message ?? READ_ERROR_MESSAGE);
    if (!row || !isCampaignDeliverable(row, new Date().toISOString())) return null;

    const targetRows = await readAllRows<AdTargetRow>((from, to) =>
      adsDb
        .from(TARGETS_TABLE)
        .select("campaign_id, location_id, target_scope")
        .eq("campaign_id", id)
        .order("id", { ascending: true })
        .range(from, to),
    );

    return rowToCampaign(row, targetRows.map(rowToTarget));
  }
}
