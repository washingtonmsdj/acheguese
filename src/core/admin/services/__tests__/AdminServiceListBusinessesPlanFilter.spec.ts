import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanTier } from '@/core/billing/types';

// Onda 276: filtro de plano do admin de Empresas era oferecido na UI e
// ignorado pelo service (admin filtrava "Pro" e via todas). O tier exibido
// tambem era o plan_code cru (`base-pro`), diferente dos valores do filtro.

const businesses = [
  { id: 'biz-free', profile_id: 'p1', business_name: 'Free Sem Assinatura', slug: 'free', status: 'active', created_at: '2026-01-01' },
  { id: 'biz-pro', profile_id: 'p2', business_name: 'Pro Catalogo', slug: 'pro', status: 'active', created_at: '2026-01-02' },
  { id: 'biz-delivery', profile_id: 'p3', business_name: 'Delivery Puro', slug: 'delivery', status: 'active', created_at: '2026-01-03' },
  { id: 'biz-pro2', profile_id: 'p4', business_name: 'Pro Dois', slug: 'pro2', status: 'active', created_at: '2026-01-04' },
];

const planCodeByBusiness: Record<string, string | null> = {
  'biz-free': null,
  'biz-pro': 'base-pro',
  'biz-delivery': 'delivery',
  'biz-pro2': 'pro',
};

function makeBuilder(table: string) {
  const eqFilters: Record<string, unknown> = {};
  let limitValue: number | undefined;
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: (column: string, value: unknown) => {
      eqFilters[column] = value;
      return builder;
    },
    ilike: () => builder,
    in: () => builder,
    or: () => builder,
    order: () => builder,
    limit: (value: number) => {
      limitValue = value;
      return builder;
    },
    maybeSingle: async () => {
      const planCode = planCodeByBusiness[String(eqFilters.business_id)];
      return { data: planCode ? { plan_code: planCode } : null, error: null };
    },
    then: (resolve: (value: unknown) => void) => {
      if (table === 'business_data') {
        const rows = limitValue ? businesses.slice(0, limitValue) : businesses;
        resolve({ data: rows, error: null });
      } else {
        resolve({ data: [], error: null });
      }
    },
  };
  return builder;
}

vi.mock('@/integrations/supabase', () => ({
  supabase: { from: (table: string) => makeBuilder(table) },
}));
vi.mock('@/core/profiles/services/ProfileService', () => ({ profileService: {} }));
vi.mock('@/core/admin/services/AdminMotoboyReadService', () => ({
  AdminMotoboyReadService: { countDeliveredBySource: vi.fn(async () => 0) },
}));
vi.mock('@/core/business/services/BusinessService', () => ({ BusinessService: {} }));
vi.mock('@/core/analytics/AnalyticsService', () => ({ AnalyticsService: {} }));
vi.mock('@/shared/utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { AdminService } from '../AdminService';

describe('AdminService.listBusinesses — filtro de plano (onda 276)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sem filtro lista todas com tier normalizado (base-pro -> pro, sem assinatura -> free)', async () => {
    const result = await AdminService.listBusinesses();
    expect(result.error).toBeNull();
    expect(result.data?.map((b) => [b.id, b.plan_tier])).toEqual([
      ['biz-free', PlanTier.FREE],
      ['biz-pro', PlanTier.PRO],
      ['biz-delivery', PlanTier.DELIVERY],
      ['biz-pro2', PlanTier.PRO],
    ]);
  });

  it('filtrar Pro devolve so Pro (antes devolvia todas)', async () => {
    const result = await AdminService.listBusinesses({ plan_tier: PlanTier.PRO });
    expect(result.data?.map((b) => b.id)).toEqual(['biz-pro', 'biz-pro2']);
  });

  it('filtrar Free inclui empresa sem assinatura', async () => {
    const result = await AdminService.listBusinesses({ plan_tier: PlanTier.FREE });
    expect(result.data?.map((b) => b.id)).toEqual(['biz-free']);
  });

  it('limit corta depois do filtro, nao antes', async () => {
    const result = await AdminService.listBusinesses({ plan_tier: PlanTier.PRO, limit: 1 });
    expect(result.data?.map((b) => b.id)).toEqual(['biz-pro']);
  });

  it('plano desconhecido falha fechado em vez de listar todas', async () => {
    const result = await AdminService.listBusinesses({ plan_tier: 'enterprise' as PlanTier });
    expect(result.data).toBeNull();
    expect(result.error).toContain('Plano invalido');
  });
});
