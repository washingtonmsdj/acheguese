import { supabase } from '@/integrations/supabase';
import { CatalogService } from '@/core/billing/services/CatalogService';
import type { PlanEntitlements } from '@/core/billing/types';
import { getBaselineEntitlements } from '@/core/billing/entitlementBaselines';
import { PlanTier } from '@/core/billing/types';
import { BillingEntitlementsRpcService } from '@/core/billing/services/BillingEntitlementsRpcService';
import { logger } from '@/shared/utils/logger';

type QueryError = { message?: string | null };

type QueryArrayResult<T> = {
  data: T[] | null;
  error: QueryError | null;
};

type QuerySingleResult<T> = {
  data: T | null;
  error: QueryError | null;
};

type QueryBuilder<T extends object> = PromiseLike<QueryArrayResult<T>> & {
  select(columns?: string): QueryBuilder<T>;
  eq(column: string, value: unknown): QueryBuilder<T>;
  in(column: string, values: readonly unknown[]): QueryBuilder<T>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<T>;
  limit(value: number): QueryBuilder<T>;
  maybeSingle(): Promise<QuerySingleResult<T>>;
};

type EntitlementDbClient = {
  from<T extends object>(table: string): QueryBuilder<T>;
};

const entitlementDb = supabase as unknown as EntitlementDbClient;

export interface EntitlementContext {
  user_id: string;
  business_id?: string;
  subscription_scope?: 'user' | 'business' | 'profile' | 'worker';
}

export interface ResolvedEntitlements extends PlanEntitlements {
  planTier: string;
  planName: string;
  isActive: boolean;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
}

type SnapshotPolicy = Partial<PlanEntitlements> & {
  can_use_premium_public_page?: boolean;
  can_use_short_premium_link?: boolean;
  can_use_custom_qr_code?: boolean;
  can_use_advanced_menu?: boolean;
  can_receive_internal_orders?: boolean;
  can_use_motoboy_network?: boolean;
  can_use_promotions?: boolean;
  can_use_basic_analytics?: boolean;
  can_use_advanced_analytics?: boolean;
  max_menu_items?: number | null;
  max_promotions?: number | null;
  max_images?: number | null;
  max_categories?: number | null;
  max_orders_per_day?: number | null;
  additional_entitlements?: Partial<PlanEntitlements> | null;
};

type ContractSnapshot = {
  catalog_item?: {
    entitlements?: Partial<PlanEntitlements> | null;
    catalog_entitlement_policy?: SnapshotPolicy | SnapshotPolicy[] | null;
  } | null;
  overrides?: Partial<PlanEntitlements> | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * O contract_snapshot e JSONB/RPC: o cast antigo deixava string "false"
 * (truthy), limite negativo/texto e chave desconhecida atravessarem como
 * entitlement provado. So campo com tipo provado entra; o resto cai para o
 * baseline do tier, nunca concede. Aliases nao sao aceitos do snapshot:
 * sao derivados do campo canonico em withAliases.
 */
function sanitizeEntitlements(
  value: unknown,
  tier: PlanTier,
): Partial<PlanEntitlements> {
  if (!isRecord(value)) return {};
  const baseline = getBaselineEntitlements(tier);
  const sanitized: Record<string, boolean | number | null> = {};
  for (const [key, baselineValue] of Object.entries(baseline)) {
    const candidate = value[key];
    if (typeof baselineValue === 'boolean') {
      if (typeof candidate === 'boolean') sanitized[key] = candidate;
    } else if (
      candidate === null ||
      (typeof candidate === 'number' &&
        Number.isSafeInteger(candidate) &&
        candidate >= 0)
    ) {
      sanitized[key] = candidate as number | null;
    }
  }
  return sanitized as Partial<PlanEntitlements>;
}

function sanitizePolicyBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function sanitizePolicyLimit(
  value: unknown,
): number | null | undefined {
  if (value === null) return null;
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0
    ? value
    : undefined;
}

/** Parser unico do snapshot cru (tabela e broker); forma divergente = ausencia. */
function parseContractSnapshot(value: unknown, tier: PlanTier): ContractSnapshot | null {
  if (!isRecord(value)) return null;
  const catalogItem = isRecord(value.catalog_item) ? value.catalog_item : null;
  const rawPolicy = catalogItem?.catalog_entitlement_policy;
  const policyRecord = Array.isArray(rawPolicy)
    ? isRecord(rawPolicy[0])
      ? rawPolicy[0]
      : null
    : isRecord(rawPolicy)
      ? rawPolicy
      : null;
  const policy: SnapshotPolicy | null = policyRecord
    ? {
        can_use_premium_public_page: sanitizePolicyBoolean(policyRecord.can_use_premium_public_page),
        can_use_short_premium_link: sanitizePolicyBoolean(policyRecord.can_use_short_premium_link),
        can_use_custom_qr_code: sanitizePolicyBoolean(policyRecord.can_use_custom_qr_code),
        can_use_advanced_menu: sanitizePolicyBoolean(policyRecord.can_use_advanced_menu),
        can_receive_internal_orders: sanitizePolicyBoolean(policyRecord.can_receive_internal_orders),
        can_use_motoboy_network: sanitizePolicyBoolean(policyRecord.can_use_motoboy_network),
        can_use_promotions: sanitizePolicyBoolean(policyRecord.can_use_promotions),
        can_use_basic_analytics: sanitizePolicyBoolean(policyRecord.can_use_basic_analytics),
        can_use_advanced_analytics: sanitizePolicyBoolean(policyRecord.can_use_advanced_analytics),
        max_menu_items: sanitizePolicyLimit(policyRecord.max_menu_items),
        max_promotions: sanitizePolicyLimit(policyRecord.max_promotions),
        max_images: sanitizePolicyLimit(policyRecord.max_images),
        max_categories: sanitizePolicyLimit(policyRecord.max_categories),
        max_orders_per_day: sanitizePolicyLimit(policyRecord.max_orders_per_day),
        additional_entitlements: sanitizeEntitlements(
          policyRecord.additional_entitlements,
          tier,
        ),
      }
    : null;
  return {
    catalog_item: catalogItem
      ? {
          entitlements: isRecord(catalogItem.entitlements)
            ? sanitizeEntitlements(catalogItem.entitlements, tier)
            : null,
          catalog_entitlement_policy: policy,
        }
      : null,
    overrides: sanitizeEntitlements(value.overrides, tier),
  };
}

interface SubscriptionData {
  id: string;
  plan_code: string;
  status_v2: string;
  subscription_scope: string;
  current_period_end: string | null;
  contract_snapshot: unknown;
}

function toPlanTier(value: string | null | undefined): PlanTier {
  const normalized = value?.replace(/^base-/, '');
  if (normalized === PlanTier.DELIVERY) return PlanTier.DELIVERY;
  if (normalized === PlanTier.PRO) return PlanTier.PRO;
  return PlanTier.FREE;
}

function withAliases(entitlements: PlanEntitlements): PlanEntitlements {
  return {
    ...entitlements,
    canUsePremiumSite: entitlements.canUsePremiumPublicPage,
    canUseShortLink: entitlements.canUseShortPremiumLink,
    canUseAdvancedCatalog: entitlements.canUseAdvancedMenu,
    canUseInternalOrders: entitlements.canReceiveInternalOrders,
    canUseDeliveryRequests: entitlements.canRequestDelivery,
    canUseDeliveryTracking: entitlements.canTrackDelivery,
    canUseDeliveryNetwork: entitlements.canUseMotoboyNetwork,
  };
}

function asSnapshotPolicy(
  value: SnapshotPolicy | SnapshotPolicy[] | null | undefined,
): SnapshotPolicy | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function snapshotEntitlements(
  snapshot: ContractSnapshot | null,
  tier: PlanTier,
): PlanEntitlements | null {
  const direct = snapshot?.catalog_item?.entitlements;
  if (direct && Object.keys(direct).length > 0) {
    return withAliases({ ...getBaselineEntitlements(tier), ...direct });
  }

  const policy = asSnapshotPolicy(snapshot?.catalog_item?.catalog_entitlement_policy);
  if (!policy) return null;

  const baseline = getBaselineEntitlements(tier);
  const extras = policy.additional_entitlements ?? {};
  return withAliases({
    ...baseline,
    ...extras,
    canUsePremiumPublicPage:
      policy.can_use_premium_public_page ?? baseline.canUsePremiumPublicPage,
    canUseShortPremiumLink:
      policy.can_use_short_premium_link ?? baseline.canUseShortPremiumLink,
    canUseCustomQRCode:
      policy.can_use_custom_qr_code ?? baseline.canUseCustomQRCode,
    canUseAdvancedMenu:
      policy.can_use_advanced_menu ?? baseline.canUseAdvancedMenu,
    canReceiveInternalOrders:
      policy.can_receive_internal_orders ?? baseline.canReceiveInternalOrders,
    canUseMotoboyNetwork:
      policy.can_use_motoboy_network ?? baseline.canUseMotoboyNetwork,
    canUsePromotions:
      policy.can_use_promotions ?? baseline.canUsePromotions,
    canUseBasicAnalytics:
      policy.can_use_basic_analytics ?? baseline.canUseBasicAnalytics,
    canUseAdvancedAnalytics:
      policy.can_use_advanced_analytics ?? baseline.canUseAdvancedAnalytics,
    maxMenuItems:
      policy.max_menu_items !== undefined ? policy.max_menu_items : baseline.maxMenuItems,
    maxPromotions:
      policy.max_promotions !== undefined ? policy.max_promotions : baseline.maxPromotions,
    maxImages:
      policy.max_images !== undefined ? policy.max_images : baseline.maxImages,
    maxCategories:
      policy.max_categories !== undefined ? policy.max_categories : baseline.maxCategories,
    maxOrdersPerDay:
      policy.max_orders_per_day !== undefined
        ? policy.max_orders_per_day
        : baseline.maxOrdersPerDay,
  });
}

function buildResolved(
  entitlements: PlanEntitlements,
  planTier: string,
  planName: string,
  isActive: boolean,
  subscriptionStatus: string,
  currentPeriodEnd: string | null,
  overrides?: Partial<PlanEntitlements> | null,
): ResolvedEntitlements {
  return {
    ...withAliases({ ...entitlements, ...(overrides ?? {}) }),
    planTier,
    planName,
    isActive,
    subscriptionStatus,
    currentPeriodEnd,
  };
}

export class EntitlementResolver {
  static async resolve(context: EntitlementContext): Promise<ResolvedEntitlements> {
    try {
      const subscription = await this.getActiveSubscription(context);

      if (!subscription) {
        return this.resolveFree(false);
      }

      if (subscription.status_v2 !== 'active' && subscription.status_v2 !== 'trialing') {
        return this.resolveFree(false);
      }

      const tier = toPlanTier(subscription.plan_code);
      const contractSnapshot = parseContractSnapshot(
        subscription.contract_snapshot,
        tier,
      );
      const plan = await CatalogService.getPublishedPlanByCode(subscription.plan_code);
      const entitlements =
        plan?.entitlements ??
        snapshotEntitlements(contractSnapshot, tier) ??
        getBaselineEntitlements(tier);

      return buildResolved(
        entitlements,
        plan?.code ?? subscription.plan_code,
        plan?.name ?? subscription.plan_code,
        true,
        subscription.status_v2,
        subscription.current_period_end,
        contractSnapshot?.overrides,
      );
    } catch (error) {
      logger.error('[EntitlementResolver] Erro ao resolver entitlements:', error);
      return this.resolveFree(false);
    }
  }

  private static async resolveFree(isActive: boolean): Promise<ResolvedEntitlements> {
    try {
      const freePlan = await CatalogService.getPublishedPlanByCode(PlanTier.FREE);
      if (freePlan) {
        return buildResolved(
          freePlan.entitlements,
          freePlan.code,
          freePlan.name,
          isActive,
          isActive ? 'active' : 'inactive',
          null,
        );
      }
    } catch (error) {
      logger.warn('[EntitlementResolver] Catalogo Free indisponivel; usando baseline tecnico', error);
    }

    return buildResolved(
      getBaselineEntitlements(PlanTier.FREE),
      PlanTier.FREE,
      'Free',
      isActive,
      isActive ? 'active' : 'inactive',
      null,
    );
  }

  private static async getActiveSubscription(
    context: EntitlementContext,
  ): Promise<SubscriptionData | null> {
    try {
      if (context.subscription_scope === 'business') {
        if (!context.business_id) return null;

        const snapshot =
          await BillingEntitlementsRpcService.getBusinessSubscriptionSnapshot(
            context.business_id,
          );

        if (!snapshot) return null;

        return {
          id: `broker-business-${context.business_id}`,
          plan_code: snapshot.plan_code,
          status_v2: snapshot.status_v2,
          subscription_scope: snapshot.subscription_scope,
          current_period_end: snapshot.current_period_end,
          contract_snapshot: snapshot.contract_snapshot,
        };
      }

      const { data, error } = await entitlementDb
        .from<SubscriptionData>('user_subscriptions')
        .select(`
          id,
          plan_code,
          status_v2,
          subscription_scope,
          current_period_end,
          contract_snapshot
        `)
        .in('status_v2', ['active', 'trialing'])
        .eq('subscription_scope', 'user')
        .eq('user_id', context.user_id)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        logger.error('[EntitlementResolver] Erro ao buscar assinatura:', error);
        return null;
      }

      return data;
    } catch (error) {
      logger.error('[EntitlementResolver] Erro ao buscar assinatura:', error);
      return null;
    }
  }

  static async check(
    context: EntitlementContext,
    entitlement: keyof PlanEntitlements,
  ): Promise<boolean> {
    const resolved = await this.resolve(context);
    const value = resolved[entitlement];

    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value > 0;
    if (value === null) return true;
    return false;
  }

  static async hasShortPremiumLink(context: EntitlementContext): Promise<boolean> {
    return this.check(context, 'canUseShortPremiumLink');
  }
}

export const entitlementResolver = EntitlementResolver;
