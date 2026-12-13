import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase', () => ({ supabase: { from: vi.fn() } }));

import { CatalogService, type CatalogItem } from '../services/CatalogService';

// Pagamentos onda 18: price_cents do catálogo billing cru.
// pricing ausente virava ?? 0 => plano pago exibido "Grátis";
// negativo/NaN/fracionado exibido como preço. Fail-closed:
// só inteiro >= 0 é preço; pago sem preço válido = ausência
// (null + "Valor no checkout"), nunca grátis inventado.
const base: CatalogItem = {
  id: '2',
  code: 'base-pro',
  name: 'Plano Pro',
  item_code: 'base-pro',
  item_name: 'Plano Pro',
  item_type: 'base_plan',
  plan_tier: 'pro',
  entity_family: 'company',
  vertical: null,
  pricing_model: 'subscription',
  status: 'published',
  description: null,
  features: [],
  display_order: 2,
  is_featured: true,
  created_at: '2026-04-21T00:00:00Z',
  updated_at: '2026-04-21T00:00:00Z',
};

afterEach(() => vi.restoreAllMocks());

async function published(item: CatalogItem) {
  vi.spyOn(CatalogService, 'getPublishedBasePlans').mockResolvedValue([item]);
  const [plan] = await CatalogService.getPublishedPlans();
  return plan;
}

describe('preço do catálogo billing fail-closed (onda 18)', () => {
  it('plano pago sem pricing_policy não vira Grátis', async () => {
    const plan = await published({ ...base });
    expect(plan.priceCents).toBeNull();
    expect(plan.priceDisplay).toBe('Valor no checkout');
  });

  it('price_cents negativo/NaN/fracionado vira ausência', async () => {
    for (const price_cents of [-4990, Number.NaN, 49.9]) {
      const plan = await published({
        ...base,
        pricing_policy: { price_cents, currency: 'BRL', billing_period: 'monthly' },
      });
      expect(plan.priceCents).toBeNull();
      expect(plan.priceDisplay).toBe('Valor no checkout');
    }
  });

  it('preço válido e plano free seguem como antes', async () => {
    const pro = await published({
      ...base,
      pricing_policy: { price_cents: 4990, currency: 'BRL', billing_period: 'monthly' },
    });
    expect(pro.priceCents).toBe(4990);
    expect(pro.priceDisplay).toContain('49');

    const free = await published({
      ...base,
      item_code: 'base-free',
      plan_tier: 'free',
      pricing_model: 'free',
    });
    expect(free.priceCents).toBe(0);
    expect(free.priceDisplay).toBe('Grátis');
  });
});
