import { supabase } from "@/integrations/supabase";
import { parseFareMoney } from "@/core/mobility/services/fareMoney";
import { roundBrlAmount } from "@/shared/utils/currency";
import { resolveSafeRedirectUrl } from "@/shared/utils/safeRedirect";
import { isDeliverableAdPlacementKey } from "../config/adPlacements";
import type {
  AdCampaignBillingStatus,
  AdCampaignReviewStatus,
  AdCampaignSource,
  AdCampaignStatus,
  AdPlacementKey,
  AdTargetScope,
} from "@/core/business/promotions/types";
import { fetchAllRows } from "@/shared/utils/exhaustiveRead";

const CAMPAIGNS_TABLE = "ad_campaigns";
const CAMPAIGN_MANAGEMENT_SELECT = [
  "id",
  "owner_business_id",
  "advertiser_name",
  "advertiser_contact",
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
  "budget_total",
  "territory_ref_id",
  "territory_type",
  "rejection_reason",
  "created_at",
  "updated_at",
].join(",");

export type AdCampaignTerritoryType = "city" | "district" | "neighborhood";

export interface AdCampaignRequestInput {
  ownerBusinessId: string;
  advertiserName: string;
  advertiserContact?: string | null;
  title: string;
  description: string;
  imageUrl?: string | null;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  placementKey: AdPlacementKey;
  startsAt: string;
  endsAt?: string | null;
  budgetTotal?: number | null;
  territoryRefId: string;
  territoryType: AdCampaignTerritoryType;
  targets?: Array<{
    locationId: string;
    targetScope: AdTargetScope;
  }>;
}

export interface BusinessAdCampaignSummary {
  id: string;
  owner_business_id: string | null;
  advertiser_name: string;
  advertiser_contact: string | null;
  title: string;
  description: string | null;
  image_url: string | null;
  cta_label: string | null;
  cta_url: string | null;
  status: AdCampaignStatus;
  review_status: AdCampaignReviewStatus;
  billing_status: AdCampaignBillingStatus;
  source: AdCampaignSource;
  placement_key: AdPlacementKey;
  priority: number;
  starts_at: string;
  ends_at: string | null;
  budget_total: number | null;
  territory_ref_id: string;
  territory_type: AdCampaignTerritoryType;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

// budget_total e NUMERIC no banco: pode chegar como string via
// PostgREST. O summary promete number | null — quem le parseia
// fail-closed (mesmo SSOT do admin), nunca entrega numero cru.
type AdCampaignManagementRow = Omit<BusinessAdCampaignSummary, "budget_total"> & {
  budget_total: number | string | null;
};

type QueryPayload<T> = {
  data: T[] | null;
  error: { message?: string | null } | null;
};

type QueryBuilder<T> = PromiseLike<QueryPayload<T>> & {
  select(columns: string): QueryBuilder<T>;
  eq(column: string, value: string): QueryBuilder<T>;
  order(column: string, options: { ascending: boolean }): QueryBuilder<T>;
  range(from: number, to: number): PromiseLike<QueryPayload<T>>;
};

type AdCampaignRequestPayload = {
  owner_business_id: string;
  advertiser_name: string;
  advertiser_contact?: string;
  title: string;
  description: string;
  image_url?: string;
  cta_label?: string;
  cta_url?: string;
  placement_key: AdPlacementKey;
  starts_at: string;
  ends_at?: string;
  budget_total?: number;
  territory_ref_id: string;
  territory_type: AdCampaignTerritoryType;
  targets: Array<{
    location_id: string;
    target_scope: AdTargetScope;
  }>;
};

type AdCampaignManagementDbClient = {
  from(table: typeof CAMPAIGNS_TABLE): QueryBuilder<AdCampaignManagementRow>;
  rpc(
    functionName: "request_ad_campaign",
    args: { payload: AdCampaignRequestPayload },
  ): Promise<{
    data: string | null;
    error: { message?: string | null } | null;
  }>;
};

const adsManagementDb = supabase as unknown as AdCampaignManagementDbClient;

function trimRequired(
  value: string,
  fieldName: string,
  maxLength: number,
  minLength = 1,
): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${fieldName} e obrigatorio.`);
  if (trimmed.length < minLength) {
    throw new Error(`${fieldName} deve ter pelo menos ${minLength} caracteres.`);
  }
  if (trimmed.length > maxLength) {
    throw new Error(`${fieldName} excede ${maxLength} caracteres.`);
  }
  return trimmed;
}

function trimOptional(value: string | null | undefined, maxLength: number): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > maxLength) {
    throw new Error(`Campo excede ${maxLength} caracteres.`);
  }
  return trimmed;
}

function normalizeIsoDate(value: string, fieldName: string): string {
  const trimmed = trimRequired(value, fieldName, 40);
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const candidate = dateOnly ? `${trimmed}T00:00:00.000Z` : trimmed;
  const date = new Date(candidate);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`${fieldName} invalido.`);
  }
  // Data de calendario inexistente (2026-02-31) nao rola em silencio
  // para outro dia (2026-03-03): a campanha nasceria em data que o
  // anunciante nunca digitou.
  if (
    dateOnly &&
    (date.getUTCFullYear() !== Number(dateOnly[1]) ||
      date.getUTCMonth() + 1 !== Number(dateOnly[2]) ||
      date.getUTCDate() !== Number(dateOnly[3]))
  ) {
    throw new Error(`${fieldName} invalido.`);
  }
  return date.toISOString();
}

function normalizeOptionalIsoDate(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return normalizeIsoDate(trimmed, "Data final");
}

function normalizeBudget(value: number | null | undefined): number | undefined {
  if (value === null || value === undefined) return undefined;
  if (!Number.isFinite(value) || value < 0) {
    throw new Error("Orcamento invalido.");
  }
  // >2 casas não arredonda em silêncio: orçamento digitado errado
  // (10.999) recusava virar 11 sem o anunciante ver. Poeira de float
  // dentro da tolerância normaliza pelo SSOT.
  const rounded = roundBrlAmount(value, "Orcamento");
  if (Math.abs(rounded - value) > 1e-9) {
    throw new Error("Orcamento invalido.");
  }
  return rounded;
}

// CTA/imagem so valem como caminho interno seguro ou URL http(s) absoluta.
// Sem isso, javascript:/data:/lixo sem esquema eram aceitos com sucesso e a
// campanha aprovada nascia com CTA morto (safeRedirect bloqueia na exibicao)
// ou imagem quebrada, sem o anunciante saber.
function normalizeOptionalAdUrl(
  value: string | null | undefined,
  fieldName: string,
): string | undefined {
  const trimmed = trimOptional(value, 500);
  if (!trimmed) return undefined;
  const isInternalPath = trimmed.startsWith("/") && !trimmed.startsWith("//");
  const isHttpUrl = /^https?:\/\//i.test(trimmed);
  if (!isInternalPath && !isHttpUrl) {
    throw new Error(`${fieldName} invalida.`);
  }
  if (isHttpUrl) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error(`${fieldName} invalida.`);
    }
    if (parsed.username || parsed.password) {
      throw new Error(`${fieldName} invalida.`);
    }
  }
  const safeUrl = resolveSafeRedirectUrl(trimmed, {
    allowRelative: true,
    allowAnyHttpOrigin: true,
    context: "ad-campaign-request",
  });
  if (!safeUrl) throw new Error(`${fieldName} invalida.`);
  return safeUrl;
}

function buildPayload(input: AdCampaignRequestInput): AdCampaignRequestPayload {
  if (!isDeliverableAdPlacementKey(input.placementKey)) {
    throw new Error(
      "Esta posição de anúncio ainda não está disponível. Escolha os anúncios locais da Home ou o feed patrocinado.",
    );
  }
  const territoryRefId = trimRequired(input.territoryRefId, "Territorio", 80);
  const territoryType = input.territoryType;
  const targets = input.targets?.length
    ? input.targets
    : [{ locationId: territoryRefId, targetScope: territoryType }];
  const ctaLabel = trimOptional(input.ctaLabel, 36);
  const ctaUrl = normalizeOptionalAdUrl(input.ctaUrl, "URL do CTA");
  // O card so exibe CTA com rotulo E destino; um sem o outro e CTA morto
  // aceito em silencio (mesma regra de TerritorialHighlightService).
  if (Boolean(ctaLabel) !== Boolean(ctaUrl)) {
    throw new Error("Texto do CTA e URL do CTA devem ser informados juntos.");
  }

  const startsAt = normalizeIsoDate(input.startsAt, "Data inicial");
  const endsAt = normalizeOptionalIsoDate(input.endsAt);
  // Janela vazia ou invertida nunca e elegivel (starts_at <= agora <
  // ends_at): recusar aqui em vez de anunciar "enviado para revisao"
  // para uma campanha que jamais pode aparecer.
  if (endsAt !== undefined && endsAt <= startsAt) {
    throw new Error("Data final deve ser posterior a data inicial.");
  }

  return {
    owner_business_id: trimRequired(input.ownerBusinessId, "Empresa", 80),
    advertiser_name: trimRequired(input.advertiserName, "Anunciante", 120, 2),
    advertiser_contact: trimOptional(input.advertiserContact, 160),
    title: trimRequired(input.title, "Titulo", 90, 4),
    description: trimRequired(input.description, "Descricao", 220, 8),
    image_url: normalizeOptionalAdUrl(input.imageUrl, "URL da imagem"),
    cta_label: ctaLabel,
    cta_url: ctaUrl,
    placement_key: input.placementKey,
    starts_at: startsAt,
    ends_at: endsAt,
    budget_total: normalizeBudget(input.budgetTotal),
    territory_ref_id: territoryRefId,
    territory_type: territoryType,
    targets: targets.map((target) => ({
      location_id: trimRequired(target.locationId, "Target", 80),
      target_scope: target.targetScope,
    })),
  };
}

// Janela ja encerrada nunca entrega (a entrega exige ends_at > agora):
// aceitar a solicitacao seria sucesso falso — campanha aprovada e paga
// que jamais aparece. Inicio no passado sem fim vale: comeca na aprovacao.
function assertWindowNotElapsed(payload: AdCampaignRequestPayload): void {
  if (payload.ends_at && Date.parse(payload.ends_at) <= Date.now()) {
    throw new Error("A data final da campanha já passou. Informe uma data final futura.");
  }
}

export class AdCampaignRequestService {
  static async listBusinessCampaigns(
    ownerBusinessId: string,
  ): Promise<BusinessAdCampaignSummary[]> {
    const businessId = ownerBusinessId.trim();
    // Empresa ausente e erro de chamada, nao "nenhum anuncio": devolver
    // [] aqui mascarava o desconhecido como vazio provado. A tela do
    // gestor ja so consulta com empresa resolvida (enabled).
    if (!businessId) throw new Error("Empresa e obrigatoria para listar anuncios.");

    // Leitura exaustiva (SSOT exhaustiveRead): a consulta unica era
    // cortada pelo PostgREST em 1000 linhas sem sinal — campanhas
    // alem do teto sumiam da tela do gestor em silencio. Ordem total
    // created_at + id para as faixas nao repetirem/pularem linhas com
    // o mesmo instante. Erro em qualquer faixa propaga; parcial nunca
    // se disfarca de completo.
    const { data, error } = await fetchAllRows<AdCampaignManagementRow>(
      async (from, to) => {
        const page = await adsManagementDb
          .from(CAMPAIGNS_TABLE)
          .select(CAMPAIGN_MANAGEMENT_SELECT)
          .eq("owner_business_id", businessId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to);
        // data null sem erro e resposta desconhecida, nao pagina vazia.
        if (!page.error && !Array.isArray(page.data)) {
          return {
            data: null,
            error: { message: "Nao foi possivel listar anuncios." },
          };
        }
        return page;
      },
      500,
    );

    if (error) throw new Error(error.message ?? "Nao foi possivel listar anuncios.");
    if (!data) throw new Error("Nao foi possivel listar anuncios.");
    return data.map((row) => ({
      ...row,
      budget_total: parseFareMoney(row.budget_total),
    }));
  }

  static async requestBusinessCampaign(input: AdCampaignRequestInput): Promise<string> {
    const payload = buildPayload(input);
    assertWindowNotElapsed(payload);
    const { data, error } = await adsManagementDb.rpc("request_ad_campaign", { payload });

    if (error) throw new Error(error.message ?? "Nao foi possivel solicitar anuncio.");
    if (!data) throw new Error("A solicitacao nao retornou identificador.");
    return data;
  }
}
