import { beforeEach, describe, expect, it, vi } from 'vitest';

// Pagamentos onda 19: dinheiro das regras de pricing (core/pricing) cru.
// mapToRule fazia Number(...) — negativo/NaN/>2 casas do banco viravam
// PricingRule "válida"; createRule/updateRule gravavam parseFloat do
// diálogo admin (NaN/negativo) sem validar. Fail-closed na fronteira:
// leitura de campo monetário inválido rejeita a regra; escrita inválida
// é barrada antes de tocar o banco; taxa/multiplicador inválido some
// (ausência), nunca vira número inventado.

const { rowsHolder, fromMock } = vi.hoisted(() => {
  const rowsHolder: { rows: unknown[] } = { rows: [] };
  function makeBuilder() {
    const builder: Record<string, unknown> = {};
    for (const m of ['select', 'order', 'eq', 'or', 'limit', 'range', 'insert', 'update']) {
      builder[m] = () => builder;
    }
    builder['maybeSingle'] = async () => ({ data: rowsHolder.rows[0] ?? null, error: null });
    builder['single'] = async () => ({ data: { id: 'rule-1' }, error: null });
    builder['then'] = (resolve: (v: unknown) => void) =>
      resolve({ data: rowsHolder.rows, error: null });
    return builder;
  }
  return { rowsHolder, fromMock: vi.fn(() => makeBuilder()) };
});

vi.mock('@/integrations/supabase', () => ({ supabase: { from: fromMock } }));
vi.mock('@/core/infrastructure/edge-functions/edgeFunctionBroker', () => ({
  invokeNullableSupabaseBroker: vi.fn(async () => 'rule-1'),
  invokeSupabaseBroker: vi.fn(async () => ({})),
}));
vi.mock('@/shared/utils/errorTracking', () => ({ trackError: vi.fn() }));
vi.mock('@/shared/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { PricingService } from '../services/PricingService';
import { PricingError } from '../types';

const service = PricingService.getInstance();

const validRow = {
  id: 'rule-1',
  mode: 'ride',
  name: 'Regra',
  base_fare: '5.50',
  price_per_km: 2.5,
  price_per_minute: '0.50',
  minimum_fare: 8,
  maximum_fare: null,
  is_active: true,
  valid_from: null,
  valid_until: null,
  metadata: {},
  peak_hour_multipliers: [],
  additional_fees: [],
};

beforeEach(() => {
  rowsHolder.rows = [];
  fromMock.mockClear();
  service.clearCache();
});

describe('leitura de regra de pricing fail-closed (onda 19)', () => {
  it('campo monetário inválido no banco rejeita a regra', async () => {
    for (const bad of [
      { base_fare: -5 },
      { base_fare: 'abc' },
      { price_per_km: 1.999 },
      { minimum_fare: Number.NaN },
      { maximum_fare: -1 },
    ]) {
      rowsHolder.rows = [{ ...validRow, ...bad }];
      await expect(service.listRules()).rejects.toBeInstanceOf(PricingError);
    }
  });

  it('teto menor que o mínimo rejeita a regra', async () => {
    rowsHolder.rows = [{ ...validRow, minimum_fare: 10, maximum_fare: 5 }];
    await expect(service.listRules()).rejects.toBeInstanceOf(PricingError);
  });

  it('regra válida mapeia DECIMAL string e descarta taxa/multiplicador inválidos', async () => {
    rowsHolder.rows = [
      {
        ...validRow,
        maximum_fare: '40.00',
        peak_hour_multipliers: [
          { period_type: 'morning', multiplier: '1.5' },
          { period_type: 'night', multiplier: 'abc' },
        ],
        additional_fees: [
          { id: 'f1', label: 'Taxa', amount: '3.00', fee_type: 'fixed', reason: '' },
          { id: 'f2', label: 'Ruim', amount: -3, fee_type: 'fixed', reason: '' },
          { id: 'f3', label: 'Tipo?', amount: 2, fee_type: 'bogus', reason: '' },
        ],
      },
    ];
    const [rule] = await service.listRules();
    expect(rule.baseFare).toBe(5.5);
    expect(rule.pricePerMinute).toBe(0.5);
    expect(rule.maximumFare).toBe(40);
    expect(rule.peakHourMultipliers).toEqual({ morning: 1.5 });
    expect(rule.additionalFees).toHaveLength(1);
    expect(rule.additionalFees?.[0].amount).toBe(3);
  });
});

describe('escrita de regra de pricing fail-closed (onda 19)', () => {
  const baseRule = {
    mode: 'custom' as const,
    name: 'Regra',
    baseFare: 5,
    pricePerKm: 2,
    pricePerMinute: 0.5,
    minimumFare: 8,
    isActive: false,
  };

  it('createRule barra dinheiro inválido antes do banco', async () => {
    for (const bad of [
      { baseFare: Number.NaN },
      { pricePerKm: -1 },
      { minimumFare: 8.999 },
      { maximumFare: 5 }, // teto < mínimo (8)
    ]) {
      await expect(
        service.createRule({ ...baseRule, ...bad }, 'admin-1'),
      ).rejects.toBeInstanceOf(PricingError);
    }
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('updateRule barra dinheiro inválido antes do banco', async () => {
    await expect(
      service.updateRule('rule-1', { baseFare: -2 }, 'admin-1'),
    ).rejects.toBeInstanceOf(PricingError);
    await expect(
      service.updateRule('rule-1', { minimumFare: 10, maximumFare: 5 }, 'admin-1'),
    ).rejects.toBeInstanceOf(PricingError);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('createRule válido segue o fluxo', async () => {
    await expect(service.createRule({ ...baseRule }, 'admin-1')).resolves.toBe('rule-1');
  });
});
