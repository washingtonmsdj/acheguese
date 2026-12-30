/**
 * Business admin - administracao e estatisticas.
 *
 * Responsabilidade unica: dashboards, estatisticas, claims e cupons.
 */

import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { profileService } from "@/core/profiles/services/ProfileService";
import { AnalyticsService } from "@/core/analytics/AnalyticsService";
import { ReviewsService } from "@/core/reviews/services/ReviewsService";
import type { ReviewStats } from "@/core/reviews/types";
import {
  invokeSupabaseBroker,
  invokeSupabaseBrokerCommand,
} from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import {
  resolveCouponEligibility,
  sanitizeCouponCount,
} from "@/core/business/services/couponDiscount";


export interface CouponRecord {
  id: string;
  codigo: string;
  titulo: string;
  description: string | null;
  tipo: string | null;
  desconto: string;
  validade: string | null;
  max_usos: number | null;
  usos: number | null;
  business_logo: string | null;
  business_name: string | null;
  neighborhood: string | null;
  is_active: boolean;
}

const BUSINESS_CLAIMS_PAGE_SIZE = 1000;

/**
 * Buscar reivindicações de empresas
 *
 * Leitura exaustiva (admin onda 20): pagina com `.range()` ate
 * esgotar o conjunto filtrado, com desempate por `id`. Sem isto,
 * a consulta unica era cortada pelo PostgREST em 1.000 linhas e
 * as reivindicacoes alem da janela sumiam da tela de moderacao
 * em silencio. Onda 304A: erro em qualquer pagina PROPAGA —
 * devolver [] afirmava "nenhuma reivindicacao" (fila limpa
 * inventada) e escondia pendentes reais da moderacao. Linha
 * malformada, duplicada ou de outro status que o filtrado
 * tambem e erro, nunca exibida na fila errada.
 */
export async function getBusinessClaims(filter?: string): Promise<unknown[]> {
  const rows: unknown[] = [];
  const seenIds = new Set<string>();
  let from = 0;

  for (;;) {
    let query = supabase
      .from("business_claims")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    if (filter && filter !== "todos") {
      query = query.eq("status", filter);
    }

    const { data, error } = await query.range(
      from,
      from + BUSINESS_CLAIMS_PAGE_SIZE - 1,
    );
    if (error) throw error;

    if (!Array.isArray(data)) {
      throw new Error("Invalid business claims response");
    }
    for (const row of data) {
      const claim = row as Record<string, unknown> | null;
      if (
        !claim ||
        typeof claim !== "object" ||
        typeof claim.id !== "string" ||
        !claim.id ||
        typeof claim.user_id !== "string" ||
        !claim.user_id ||
        typeof claim.business_id !== "string" ||
        !claim.business_id ||
        typeof claim.status !== "string" ||
        !claim.status ||
        seenIds.has(claim.id) ||
        (filter && filter !== "todos" && claim.status !== filter)
      ) {
        throw new Error("Invalid business claims response");
      }
      seenIds.add(claim.id);
    }
    rows.push(...data);
    if (data.length < BUSINESS_CLAIMS_PAGE_SIZE) return rows;
    from += BUSINESS_CLAIMS_PAGE_SIZE;
  }
}

/**
 * Buscar detalhes de empresa para claim
 */
export async function getBusinessClaimDetails(
  businessId: string,
): Promise<{
  profile_id: string;
  profiles: { name: string };
  school_type: string | null;
} | null> {
  const { data: business, error: businessError } = await supabase
    .from("business_data")
    .select("profile_id")
    .eq("id", businessId)
    .maybeSingle();

  if (businessError) throw businessError;
  if (!business) return null;

  const [profile, educationResult] = await Promise.all([
    profileService.getProfileById(business.profile_id),
    supabase
      .from("education_profiles")
      .select("school_type")
      .eq("business_id", business.profile_id)
      .maybeSingle(),
  ]);

  // Onda 304A: sem saber se e escola publica, a tela liberava
  // aprovacao sem evidencia/justificativa. Erro propaga e a
  // fila mostra falha em vez de aprovar no escuro.
  if (educationResult.error) throw educationResult.error;

  return {
    profile_id: business.profile_id,
    profiles: { name: profile?.name ?? "Removida" },
    school_type: educationResult.data?.school_type ?? null,
  };
}

/**
 * Contagem total de empresas
 */
export async function getTotalBusinessesCount(): Promise<number> {
  try {
    const { count, error } = await supabase
      .from("business_data")
      .select("*", { count: "exact", head: true });

    if (error) {
      logger.error("Error getting businesses count", error, {
        service: "BusinessAdmin",
        method: "getTotalBusinessesCount",
      });
      return 0;
    }

    return count || 0;
  } catch (error) {
    logger.error("Error getting businesses count", error as Error, {
      service: "BusinessAdmin",
      method: "getTotalBusinessesCount",
    });
    return 0;
  }
}

/**
 * Contagem de empresas premium
 */
export async function getPremiumBusinessesCount(): Promise<number> {
  try {
    const { count, error } = await supabase
      .from("business_data")
      .select("*", { count: "exact", head: true })
      .eq("is_premium", true);

    if (error) {
      logger.error("Error getting premium businesses count", error, {
        service: "BusinessAdmin",
        method: "getPremiumBusinessesCount",
      });
      return 0;
    }

    return count || 0;
  } catch (error) {
    logger.error("Error getting premium businesses count", error as Error, {
      service: "BusinessAdmin",
      method: "getPremiumBusinessesCount",
    });
    return 0;
  }
}

/**
 * Empresas criadas em período
 */
export async function getBusinessesCreatedInPeriod(
  startDate: Date,
  endDate: Date,
): Promise<number> {
  try {
    const { count, error } = await supabase
      .from("business_data")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startDate.toISOString())
      .lte("created_at", endDate.toISOString());

    if (error) {
      logger.error("Error getting businesses in period", error, {
        service: "BusinessAdmin",
        method: "getBusinessesCreatedInPeriod",
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      });
      return 0;
    }

    return count || 0;
  } catch (error) {
    logger.error("Error getting businesses in period", error as Error, {
      service: "BusinessAdmin",
      method: "getBusinessesCreatedInPeriod",
    });
    return 0;
  }
}

/**
 * Timestamps de empresas criadas em período.
 * Fonte do gráfico de atividade do dashboard admin (onda 6b):
 * devolve os created_at da janela [startDate, endDate), paginando
 * até esgotar — sem o teto silencioso do getRecentBusinesses(10).
 * Erro propaga (a variante de contagem acima devolve 0; zerar a
 * série do gráfico em silêncio é o defeito que a onda corrige).
 */
export async function getBusinessesCreatedAtInPeriod(
  startDate: Date,
  endDate: Date,
): Promise<string[]> {
  const pageSize = 1000;
  const createdAt: string[] = [];

  try {
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase
        .from("business_data")
        .select("created_at")
        .gte("created_at", startDate.toISOString())
        .lt("created_at", endDate.toISOString())
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) {
        throw error;
      }

      const page = (data as Array<{ created_at: string }> | null) ?? [];
      page.forEach((row) => createdAt.push(row.created_at));
      if (page.length < pageSize) break;
    }

    return createdAt;
  } catch (error) {
    logger.error("Error getting business timestamps in period", error as Error, {
      service: "BusinessAdmin",
      method: "getBusinessesCreatedAtInPeriod",
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
    });
    throw error;
  }
}

/**
 * Métricas de negócio (views, reviews) pelo SSOT de Analytics.
 * @param startDate - Filtro de data inicial opcional para totalViews
 */
export async function getBusinessMetrics(
  businessId: string,
  startDate?: string,
): Promise<{
  totalViews: number;
  weekViews: number;
  monthViews: number;
  averageRating: number;
  totalReviews: number;
}> {
  try {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString();
    const monthAgo = new Date(now.getTime() - 30 * 86400000).toISOString();

    const [reviewStats, totalMetrics, weekMetrics, monthMetrics] = await Promise.all([
      ReviewsService.getReviewStats(businessId, "business"),
      AnalyticsService.getMetrics("business", businessId, startDate),
      AnalyticsService.getMetrics("business", businessId, weekAgo),
      AnalyticsService.getMetrics("business", businessId, monthAgo),
    ]);

    for (const result of [totalMetrics, weekMetrics, monthMetrics]) {
      if (result.error) {
        throw new Error(result.error);
      }
    }

    return {
      totalViews: totalMetrics.data?.total_views ?? 0,
      weekViews: weekMetrics.data?.total_views ?? 0,
      monthViews: monthMetrics.data?.total_views ?? 0,
      averageRating: reviewStats.average_rating ?? reviewStats.average ?? 0,
      totalReviews: reviewStats.total_reviews ?? reviewStats.total ?? 0,
    };
  } catch (error) {
    logger.error("Failed to fetch business metrics:", error);
    return {
      totalViews: 0,
      weekViews: 0,
      monthViews: 0,
      averageRating: 0,
      totalReviews: 0,
    };
  }
}

/**
 * Atualiza o status de uma reivindicação de negócio
 */
export async function updateBusinessClaimStatus(
  claimId: string,
  status: "aprovada" | "rejeitada",
  reviewNotes?: string,
): Promise<boolean> {
  try {
    await invokeSupabaseBrokerCommand({
      action: "resolveClaim",
      functionName: "admin-business-rpc",
      params: {
        claimId,
        decision: status === "aprovada" ? "approve" : "reject",
        reviewNotes: reviewNotes?.trim() || null,
      },
      serviceName: "BusinessAdmin",
    });
    return true;
  } catch (error) {
    logger.error("Error in updateBusinessClaimStatus:", error);
    return false;
  }
}

export type InstitutionAuthorityKind =
  | "maintainer"
  | "municipal_secretariat"
  | "state_secretariat"
  | "federal_authority"
  | "education_network"
  | "public_agency";

export interface GrantBusinessInstitutionScopeInput {
  authorityProfileId: string;
  targetProfileId: string;
  authorityKind: InstitutionAuthorityKind;
  evidenceUrl: string;
  grantReason: string;
}

export interface BusinessInstitutionAuthorityOption {
  profile_id: string;
  name: string;
}

export interface BusinessInstitutionSchoolOption {
  profile_id: string;
  name: string;
  school_network: string | null;
  inep_code: string | null;
}

export interface BusinessInstitutionScopeRecord {
  scope_id: string;
  authority_profile_id: string;
  authority_name: string;
  target_profile_id: string;
  target_name: string;
  authority_kind: InstitutionAuthorityKind;
  school_network: string | null;
  inep_code: string | null;
  evidence_url: string;
  grant_reason: string;
  granted_at: string;
  revoked_at: string | null;
  revocation_reason: string | null;
  is_active: boolean;
}

export interface BusinessInstitutionScopeAdminModel {
  authorities: BusinessInstitutionAuthorityOption[];
  schools: BusinessInstitutionSchoolOption[];
  scopes: BusinessInstitutionScopeRecord[];
}

const INSTITUTION_AUTHORITY_KINDS: ReadonlySet<string> = new Set([
  "maintainer",
  "municipal_secretariat",
  "state_secretariat",
  "federal_authority",
  "education_network",
  "public_agency",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isNullableNonEmptyString(value: unknown): boolean {
  return value === null || isNonEmptyString(value);
}

function isHttpUrlString(value: unknown): value is string {
  if (!isNonEmptyString(value) || value.trim().length > 2048) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isValidDateString(value: unknown): value is string {
  return isNonEmptyString(value) && !Number.isNaN(Date.parse(value));
}

function assertInstitutionScopeAdminModel(
  value: unknown,
): BusinessInstitutionScopeAdminModel {
  if (!isRecord(value)) throw new Error("Institution scope model malformed");
  const { authorities, schools, scopes } = value;
  if (!Array.isArray(authorities) || !Array.isArray(schools) || !Array.isArray(scopes)) {
    throw new Error("Institution scope model malformed");
  }
  const authorityIds = new Set<string>();
  for (const authority of authorities) {
    if (
      !isRecord(authority) ||
      !isNonEmptyString(authority.profile_id) ||
      !isNonEmptyString(authority.name) ||
      authorityIds.has(authority.profile_id)
    ) {
      throw new Error("Institution scope authority malformed");
    }
    authorityIds.add(authority.profile_id);
  }
  const schoolIds = new Set<string>();
  for (const school of schools) {
    if (
      !isRecord(school) ||
      !isNonEmptyString(school.profile_id) ||
      !isNonEmptyString(school.name) ||
      !isNullableNonEmptyString(school.school_network) ||
      !isNullableNonEmptyString(school.inep_code) ||
      schoolIds.has(school.profile_id)
    ) {
      throw new Error("Institution scope school malformed");
    }
    schoolIds.add(school.profile_id);
  }
  const scopeIds = new Set<string>();
  const activePairs = new Set<string>();
  for (const scope of scopes) {
    if (
      !isRecord(scope) ||
      !isNonEmptyString(scope.scope_id) ||
      !isNonEmptyString(scope.authority_profile_id) ||
      !isNonEmptyString(scope.authority_name) ||
      !isNonEmptyString(scope.target_profile_id) ||
      !isNonEmptyString(scope.target_name) ||
      scope.authority_profile_id === scope.target_profile_id ||
      !INSTITUTION_AUTHORITY_KINDS.has(scope.authority_kind as string) ||
      !isNullableNonEmptyString(scope.school_network) ||
      !isNullableNonEmptyString(scope.inep_code) ||
      !isHttpUrlString(scope.evidence_url) ||
      !isNonEmptyString(scope.grant_reason) ||
      !isValidDateString(scope.granted_at) ||
      typeof scope.is_active !== "boolean" ||
      scopeIds.has(scope.scope_id)
    ) {
      throw new Error("Institution scope record malformed");
    }
    // Ativo/revogado tem de fechar com a prova de revogacao: um
    // is_active mentiroso mostraria autoridade revogada como vigente
    // (ou esconderia uma vigente no historico).
    if (scope.is_active) {
      if (scope.revoked_at !== null || scope.revocation_reason !== null) {
        throw new Error("Institution scope active state inconsistent");
      }
      const pair = `${scope.authority_profile_id}:${scope.target_profile_id}`;
      if (activePairs.has(pair)) {
        throw new Error("Institution scope active pair duplicated");
      }
      activePairs.add(pair);
    } else if (
      !isValidDateString(scope.revoked_at) ||
      !isNonEmptyString(scope.revocation_reason)
    ) {
      throw new Error("Institution scope revoked state inconsistent");
    }
    scopeIds.add(scope.scope_id);
  }
  return value as unknown as BusinessInstitutionScopeAdminModel;
}

/**
 * Le o modelo administrativo de autoridade institucional sem expor a tabela
 * private ao browser. Payload malformado vira null (erro na tela), nunca
 * lista vazia/ativa inventada.
 */
export async function getBusinessInstitutionScopeAdminModel(): Promise<
  BusinessInstitutionScopeAdminModel | null
> {
  try {
    const model = await invokeSupabaseBroker<
      unknown,
      "getInstitutionScopeAdminModel"
    >({
      action: "getInstitutionScopeAdminModel",
      functionName: "admin-business-rpc",
      serviceName: "BusinessAdmin",
      noDataMessage: "Institution scope broker returned no admin model",
    });
    return assertInstitutionScopeAdminModel(model);
  } catch (error) {
    logger.error("Error loading business institution scope admin model:", error);
    return null;
  }
}

/**
 * Concede gestao institucional herdada sobre uma escola publica.
 *
 * A autorizacao real permanece no banco e no admin-business-rpc. Esta funcao
 * nao grava memberships nas escolas e nao transfere ownership estrutural.
 * Entrada invalida nao chega ao broker e ack que nao seja um id
 * nao-vazio nunca vira sucesso.
 */
export async function grantBusinessInstitutionScope(
  input: GrantBusinessInstitutionScopeInput,
): Promise<string | null> {
  const authorityProfileId = input?.authorityProfileId?.trim() ?? "";
  const targetProfileId = input?.targetProfileId?.trim() ?? "";
  const evidenceUrl = input?.evidenceUrl?.trim() ?? "";
  const grantReason = input?.grantReason?.trim() ?? "";
  if (
    !authorityProfileId ||
    !targetProfileId ||
    authorityProfileId === targetProfileId ||
    !INSTITUTION_AUTHORITY_KINDS.has(input?.authorityKind) ||
    !isHttpUrlString(evidenceUrl) ||
    grantReason.length < 10 ||
    grantReason.length > 1000
  ) {
    return null;
  }
  try {
    const scopeId = await invokeSupabaseBroker<unknown, "grantInstitutionScope">({
      action: "grantInstitutionScope",
      functionName: "admin-business-rpc",
      params: {
        authorityProfileId,
        targetProfileId,
        authorityKind: input.authorityKind,
        evidenceUrl,
        grantReason,
      },
      serviceName: "BusinessAdmin",
      noDataMessage: "Institution scope broker returned no scope id",
    });
    return isNonEmptyString(scopeId) ? scopeId.trim() : null;
  } catch (error) {
    logger.error("Error granting business institution scope:", error);
    return null;
  }
}

/**
 * Revoga imediatamente uma gestao institucional herdada. A RPC devolve
 * boolean: ack `false`/malformado e falha, nunca sucesso.
 */
export async function revokeBusinessInstitutionScope(
  scopeId: string,
  revocationReason: string,
): Promise<boolean> {
  const normalizedScopeId = scopeId?.trim() ?? "";
  const normalizedReason = revocationReason?.trim() ?? "";
  if (
    !normalizedScopeId ||
    normalizedReason.length < 10 ||
    normalizedReason.length > 1000
  ) {
    return false;
  }
  try {
    const ack = await invokeSupabaseBroker<unknown, "revokeInstitutionScope">({
      action: "revokeInstitutionScope",
      functionName: "admin-business-rpc",
      params: {
        scopeId: normalizedScopeId,
        revocationReason: normalizedReason,
      },
      serviceName: "BusinessAdmin",
      noDataMessage: "Institution scope broker returned no revoke ack",
    });
    return ack === true;
  } catch (error) {
    logger.error("Error revoking business institution scope:", error);
    return false;
  }
}

// Leitura publica fail-closed (SSOT couponDiscount, pagamentos
// onda 24): contagem presente-mas-invalida nunca chega crua na
// pagina — usos invalido vira 0 e max_usos invalido vira null
// (sem limite, nunca um numero inventado).
function sanitizeCouponRecord(row: CouponRecord): CouponRecord {
  return {
    ...row,
    usos: sanitizeCouponCount(row.usos) ?? 0,
    max_usos: sanitizeCouponCount(row.max_usos),
  };
}

/**
 * Cupons ativos
 */
export async function getActiveCoupons(): Promise<CouponRecord[]> {
  // Erro != vazio (onda 29): outage propaga para a pagina mostrar
  // alerta+retry; [] so quando a leitura confirma zero cupons.
  const { data, error } = await supabase
    .from("coupons")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (error) throw error;
  // Elegibilidade fail-closed: expirado/esgotado/desconto invalido
  // nao aparece como disponivel (contrato couponDiscount).
  return (data ?? [])
    .map((row) => sanitizeCouponRecord(row as CouponRecord))
    .filter((row) => resolveCouponEligibility(row).eligible);
}

/**
 * Cupom por ID
 */
export async function getCouponById(id: string): Promise<CouponRecord | null> {
  // Erro != nao encontrado (onda 29): null so p/ ausencia confirmada
  // (PGRST116 do .single()) ou cupom inelegivel; outage propaga.
  const { data, error } = await supabase
    .from("coupons")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    if (error.code === "PGRST116") return null;
    throw error;
  }
  if (!data) return null;
  const record = sanitizeCouponRecord(data as CouponRecord);
  // Detalhe publico exige o mesmo contrato da lista: inativo,
  // expirado ou esgotado nao expoe codigo copiavel.
  return resolveCouponEligibility(record).eligible ? record : null;
}
