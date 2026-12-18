import { describe, expect, it } from 'vitest';
import {
  catalogItemCodeFromPlanCode,
  parsePlanTierCode,
  planTierFromPlanCode,
  publicPlanCodeFromItemCode,
} from '../planTier';
import { PlanTier } from '../types';

describe('planTierFromPlanCode (SSOT)', () => {
  it.each([
    ['free', PlanTier.FREE],
    ['pro', PlanTier.PRO],
    ['delivery', PlanTier.DELIVERY],
    ['base-free', PlanTier.FREE],
    ['base-pro', PlanTier.PRO],
    ['base-delivery', PlanTier.DELIVERY],
    [' PRO ', PlanTier.PRO],
    ['Base-Delivery', PlanTier.DELIVERY],
  ])('mapeia %s para %s', (code, tier) => {
    expect(planTierFromPlanCode(code)).toBe(tier);
    expect(parsePlanTierCode(code)).toBe(tier);
  });

  it.each([null, undefined, '', '   ', 'starter', 'enterprise'])(
    'codigo ausente/desconhecido %s cai para FREE e parse null',
    (code) => {
      expect(planTierFromPlanCode(code)).toBe(PlanTier.FREE);
      expect(parsePlanTierCode(code)).toBeNull();
    },
  );

  it.each(['professional', 'pro-addon', 'delivery-addon', 'base-pro-max', 'xpro'])(
    'substring nao concede tier pago: %s',
    (code) => {
      expect(planTierFromPlanCode(code)).toBe(PlanTier.FREE);
      expect(parsePlanTierCode(code)).toBeNull();
    },
  );
});

describe('codigos do catalogo (SSOT)', () => {
  it('publicPlanCodeFromItemCode remove so o prefixo base-', () => {
    expect(publicPlanCodeFromItemCode('base-pro')).toBe('pro');
    expect(publicPlanCodeFromItemCode('gastronomy-package')).toBe(
      'gastronomy-package',
    );
  });

  it('catalogItemCodeFromPlanCode prefixa apenas plano base conhecido', () => {
    expect(catalogItemCodeFromPlanCode('pro')).toBe('base-pro');
    expect(catalogItemCodeFromPlanCode('base-delivery')).toBe('base-delivery');
    expect(catalogItemCodeFromPlanCode(' Free ')).toBe('base-free');
    expect(catalogItemCodeFromPlanCode('gastronomy-package')).toBe(
      'gastronomy-package',
    );
  });
});
