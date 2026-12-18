/**
 * AdminService - SSOT canonico de administracao
 *
 * Centraliza toda a logica de negocio de administracao.
 * Hooks e componentes NAO acessam Supabase diretamente - consomem este service.
 *
 * Responsabilidades:
 * - Gestao de empresas
 * - Gestao de perfis
 * - Visao de planos
 * - Auditoria
 * - Relatorios
 */
import { parseFareMoney } from '@/core/mobility/services/fareMoney';
import { logger } from '@/shared/utils/logger';
import { extractErrorMessage } from '@/shared/utils/friendlyError';
import { supabase } from '@/integrations/supabase';
import { buildSafeOrILikeFilters } from '@/shared/utils/sqlSanitization';
import { profileService } from '@/core/profiles/services/ProfileService';
import type { Tables } from '@/integrations/supabase';
import { AdminMotoboyReadService } from '@/core/admin/services/AdminMotoboyReadService';
import { BusinessService } from '@/core/business/services/BusinessService';
import { AnalyticsService } from '@/core/analytics/AnalyticsService';
import { PlanTier } from '@/core/billing/types';
import { planTierFromPlanCode } from '@/core/billing/planTier';

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type SingleQueryPayload<TRow> = {
  data: TRow | null;
  error: ErrorLike;
  count?: number | null;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string, options?: { count?: 'exact'; head?: boolean }): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  in(column: string, values: readonly unknown[]): TableClient<TRow>;
  or(filters: string): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  limit(value: number): TableClient<TRow>;
  maybeSingle(): Promise<SingleQueryPayload<TRow>>;
};

type AdminServiceDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const db = supabase as unknown as AdminServiceDbClient;

export interface ServiceResult<T> {
  data: T | null;
  error: string | null;
}

export interface BusinessSummary {
  id: string;
  name: string;
  slug: string;
  plan_tier: PlanTier;
  is_active: boolean;
  created_at: string;
  total_orders: number;
  total_revenue: number;
  total_deliveries: number;
}

export interface ProfileSummary {
  id: string;
  username: string;
  full_name: string;
  email: string;
  created_at: string;
  total_businesses: number;
}

export interface PlanUsage {
  business_id: string;
  business_name: string;
  plan_tier: string;
  total_orders: number;
  total_revenue: number;
  total_qr_scans: number;
  total_views: number;
}

export interface AuditLog {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  user_id: string;
  changes: Record<string, unknown>;
  created_at: string;
}

type BusinessNameRow = {
  business_name?: string | null;
  profile_id?: string | null;
};

type PlanUsageSubscriptionRow = {
  business_id: string;
  plan_code: string;
  business_data?: BusinessNameRow | readonly BusinessNameRow[] | null;
};

type BusinessDataListRow = Pick<Tables<'business_data'>, 'id' | 'profile_id' | 'business_name' | 'slug' | 'status' | 'created_at'>;
type UserSubscriptionPlanRow = { plan_code: string | null };
type OrderTotalRow = { order_total: number | null; logistics_status?: string | null };
type ProfileLinkIdRow = { id: string };

function isBusinessNameRowArray(
  relation: PlanUsageSubscriptionRow['business_data'],
): relation is readonly BusinessNameRow[] {
  return Array.isArray(relation);
}

function isBusinessNameRow(
  relation: PlanUsageSubscriptionRow['business_data'],
): relation is BusinessNameRow {
  return Boolean(relation) && typeof relation === 'object' && !Array.isArray(relation);
}

function normalizeBusinessNameRelation(
  relation: PlanUsageSubscriptionRow['business_data'],
): BusinessNameRow | null {
  if (isBusinessNameRowArray(relation)) {
    return relation[0] ?? null;
  }

  if (isBusinessNameRow(relation)) {
    return relation;
  }

  return null;
}

export const AdminService = {
  /**
   * Lista todas as empresas com resumo.
   */
  async listBusinesses(filters?: {
    plan_tier?: PlanTier;
    is_active?: boolean;
    search?: string;
    limit?: number;
  }): Promise<ServiceResult<BusinessSummary[]>> {
    try {
      // Filtro de plano desconhecido nao pode degradar para "todas":
      // era exatamente o defeito (filtro oferecido e ignorado).
      if (filters?.plan_tier !== undefined && !Object.values(PlanTier).includes(filters.plan_tier)) {
        return { data: null, error: `Plano invalido: ${String(filters.plan_tier)}` };
      }
      // Busca pelo SSOT (349B): nome + slug exibido, um .or() por
      // termo com variante sem acento; impesquisavel falha fechado.
      const searchFilters = filters?.search?.trim()
        ? buildSafeOrILikeFilters(["business_name", "slug"], filters.search)
        : [];
      if (filters?.search?.trim() && searchFilters.length === 0) {
        return { data: [], error: null };
      }

      let query = db
        .from<BusinessDataListRow>('business_data')
        .select(`
          id,
          profile_id,
          business_name,
          slug,
          status,
          created_at
        `)
        .order('created_at', { ascending: false });

      if (filters?.is_active !== undefined) {
        query = query.eq('status', filters.is_active ? 'active' : 'inactive');
      }

      for (const searchFilter of searchFilters) {
        query = query.or(searchFilter);
      }

      // O plano exibido e derivado da assinatura ativa (plan_code, ou
      // 'free' sem assinatura) — nao e coluna de business_data. Por isso
      // o filtro de plano so pode ser aplicado depois de resolver o
      // plano de cada candidata, e o limit conta linhas ja filtradas:
      // aplicar limit na consulta cortaria candidatas antes do filtro.
      const planFilter = filters?.plan_tier;

      if (filters?.limit && !planFilter) {
        query = query.limit(filters.limit);
      }

      const { data: businesses, error } = await query;

      if (error) {
        logger.error('[AdminService] listBusinesses error', error);
        return { data: null, error: error.message };
      }

      const candidates = await Promise.all(
        (businesses || []).map(async (business) => {
          const { data: subscription, error: subscriptionError } = await db
            .from<UserSubscriptionPlanRow>('user_subscriptions')
            .select('plan_code')
            .eq('business_id', business.id)
            .eq('subscription_scope', 'business')
            .in('status_v2', ['active', 'trialing'])
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          // Erro de leitura nao e "sem assinatura": virar 'free' em
          // silencio corrompe o filtro e o badge de plano.
          if (subscriptionError) {
            throw new Error(subscriptionError.message || 'Erro ao ler assinatura da empresa');
          }

          return { business, planTier: planTierFromPlanCode(subscription?.plan_code) };
        }),
      );

      const selected = (
        planFilter
          ? candidates.filter(({ planTier }) => planTier === planFilter)
          : candidates
      ).slice(0, planFilter && filters?.limit ? filters.limit : undefined);

      const businessesWithStats = await Promise.all(
        selected.map(async ({ business, planTier }) => {
          // orders nao tem business_id/total/status: o vinculo com a empresa e
          // merchant_profile_id (= business_data.profile_id, contrato do
          // GastronomyOrderOriginAdapter), o valor e order_total e o estado
          // final de entrega e logistics_status = 'delivered'.
          const { data: orderStats, error: orderError } = await db
            .from<OrderTotalRow>('orders')
            .select('order_total')
            .eq('merchant_profile_id', business.profile_id)
            .eq('logistics_status', 'delivered');

          // Erro de leitura nao e "zero pedidos/receita".
          if (orderError) {
            throw new Error(orderError.message || 'Erro ao ler pedidos da empresa');
          }

          const totalDeliveries = await AdminMotoboyReadService.countDeliveredBySource('business', business.id);
          const totalOrders = orderStats?.length || 0;
          const totalRevenue = Math.round((orderStats ?? []).reduce((sum, order) => sum + (parseFareMoney(order.order_total) ?? 0), 0) * 100) / 100;

          return {
            id: business.id,
            name: business.business_name,
            slug: business.slug,
            is_active: business.status === 'active',
            created_at: business.created_at,
            plan_tier: planTier,
            total_orders: totalOrders,
            total_revenue: totalRevenue,
            total_deliveries: totalDeliveries,
          };
        }),
      );

      return { data: businessesWithStats as BusinessSummary[], error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  /**
   * Ativa/desativa uma empresa.
   */
  async toggleBusinessStatus(
    businessId: string,
    isActive: boolean,
  ): Promise<ServiceResult<boolean>> {
    try {
      const business = await BusinessService.getBusinessById(businessId);
      if (!business) {
        return { data: null, error: 'Empresa nao encontrada' };
      }

      await BusinessService.updateBusiness(business.profile_id, {
        status: isActive ? 'active' : 'inactive',
      });

      return { data: true, error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      logger.error('[AdminService] toggleBusinessStatus error', err);
      return { data: null, error: msg };
    }
  },

  /**
   * Lista todos os perfis com resumo.
   */
  async listProfiles(filters?: {
    search?: string;
    limit?: number;
  }): Promise<ServiceResult<ProfileSummary[]>> {
    try {
      // SSOT de perfis: a leitura da tabela profiles pertence ao
      // ProfileService (trava ssot/no-direct-profile-access). A antiga
      // view de perfis completos nao existe na linhagem nem nos tipos
      // gerados; o resumo expoe full_name/email a partir de
      // name/contact_email, as colunas reais de nome e e-mail.
      const profiles = await profileService.getAdminProfilesList({
        search: filters?.search,
        limit: filters?.limit,
      });

      const profilesWithStats = await Promise.all(
        profiles.map(async (profile) => {
          // profile_links nao tem profile_id/entity_type: o vinculo de posse
          // de empresa e from_profile_id + link_type = 'owns'.
          const { data: businesses } = await db
            .from<ProfileLinkIdRow>('profile_links')
            .select('id')
            .eq('from_profile_id', profile.id)
            .eq('link_type', 'owns');

          return {
            id: profile.id,
            username: profile.username || '',
            full_name: profile.name || '',
            email: profile.email || '',
            created_at: profile.createdAt,
            total_businesses: businesses?.length || 0,
          };
        }),
      );

      return { data: profilesWithStats as ProfileSummary[], error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      logger.error('[AdminService] listProfiles error', err);
      return { data: null, error: msg };
    }
  },

  /**
   * Lista uso de planos.
   */
  async listPlanUsage(): Promise<ServiceResult<PlanUsage[]>> {
    try {
      const { data: subscriptions, error } = await db
        .from<PlanUsageSubscriptionRow>('user_subscriptions')
        .select(`
          business_id,
          plan_code,
          business_data (
            business_name,
            profile_id
          )
        `)
        .eq('subscription_scope', 'business');

      if (error) {
        logger.error('[AdminService] listPlanUsage error', error);
        return { data: null, error: error.message };
      }

      const usageData = await Promise.all(
        (subscriptions ?? []).map(async (sub) => {
          const business = normalizeBusinessNameRelation(sub.business_data);
          // orders vincula pela profile da empresa (merchant_profile_id), nao
          // pelo id de business_data; sem profile_id nao ha pedido atribuivel.
          const { data: orders } = business?.profile_id
            ? await db
                .from<OrderTotalRow>('orders')
                .select('order_total')
                .eq('merchant_profile_id', business.profile_id)
                .eq('logistics_status', 'delivered')
            : { data: [] as OrderTotalRow[] };

          const analyticsResult = await AnalyticsService.getMetrics('business', sub.business_id);
          if (analyticsResult.error) {
            logger.warn('[AdminService] listPlanUsage analytics unavailable', {
              businessId: sub.business_id,
              error: analyticsResult.error,
            });
          }

          const totalOrders = orders?.length || 0;
          const totalRevenue = Math.round((orders ?? []).reduce((sum, order) => sum + (parseFareMoney(order.order_total) ?? 0), 0) * 100) / 100;
          const metrics = analyticsResult.data;

          return {
            business_id: sub.business_id,
            business_name: business?.business_name || '',
            plan_tier: sub.plan_code,
            total_orders: totalOrders,
            total_revenue: totalRevenue,
            total_qr_scans: metrics?.qr_scans ?? 0,
            total_views: metrics?.total_views ?? 0,
          };
        }),
      );

      return { data: usageData as PlanUsage[], error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  /**
   * Busca estatisticas gerais da plataforma.
   */
  async getPlatformStats(): Promise<ServiceResult<{
    total_businesses: number;
    active_businesses: number;
    total_users: number;
    total_orders: number;
    total_revenue: number;
    total_deliveries: number;
    plan_distribution: Record<string, number>;
  }>> {
    try {
      const { count: totalBusinesses } = await db
        .from<BusinessDataListRow>('business_data')
        .select('*', { count: 'exact', head: true });

      const { count: activeBusinesses } = await db
        .from<BusinessDataListRow>('business_data')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'active');

      // SSOT de perfis: contagem total via ProfileService
      // (trava ssot/no-direct-profile-access). Em erro de leitura, a
      // estatistica degrada para 0 como fazia a contagem direta.
      const totalUsers = await profileService
        .getTotalProfilesCount()
        .catch(() => 0);

      const { data: orders } = await db
        .from<OrderTotalRow>('orders')
        .select('order_total, logistics_status');

      const completedOrders = (orders ?? []).filter((order) => order.logistics_status === 'delivered');
      const totalOrders = completedOrders.length;
      const totalRevenue = Math.round(completedOrders.reduce((sum, order) => sum + (parseFareMoney(order.order_total) ?? 0), 0) * 100) / 100;

      const totalDeliveries = await AdminMotoboyReadService.countDeliveredTotal();

      const { data: subscriptions } = await db
        .from<UserSubscriptionPlanRow>('user_subscriptions')
        .select('plan_code')
        .eq('subscription_scope', 'business')
        .in('status_v2', ['active', 'trialing']);

      const planDistributionMap = new Map<string, number>();
      for (const sub of subscriptions ?? []) {
        const tier = sub.plan_code || 'free';
        planDistributionMap.set(tier, (planDistributionMap.get(tier) ?? 0) + 1);
      }
      const planDistribution = Object.fromEntries(planDistributionMap);

      return {
        data: {
          total_businesses: totalBusinesses || 0,
          active_businesses: activeBusinesses || 0,
          total_users: totalUsers || 0,
          total_orders: totalOrders,
          total_revenue: totalRevenue,
          total_deliveries: totalDeliveries || 0,
          plan_distribution: planDistribution,
        },
        error: null,
      };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },
};
