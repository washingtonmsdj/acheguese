/**
 * Onda 292A — countPrimaryResidencesByLocationIds: erro propaga (antes
 * devolvia mapa vazio = "0 moradores" inventado) e pagina além do teto de
 * 1000 linhas do PostgREST.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  pages: [] as Array<{ data: Array<{ location_id: string }> | null; error: unknown }>,
  rangeCalls: [] as Array<[number, number]>,
}));

vi.mock('@/integrations/supabase', () => ({
  supabase: {
    from: () => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        order: () => builder,
        range: (from: number, to: number) => {
          mocks.rangeCalls.push([from, to]);
          return Promise.resolve(mocks.pages.shift() ?? { data: [], error: null });
        },
      };
      return builder;
    },
  },
}));
vi.mock('@/shared/utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock('@/shared/utils/errorTracking', () => ({ trackError: vi.fn() }));

import { residenceService } from './ResidenceService';

beforeEach(() => {
  mocks.pages = [];
  mocks.rangeCalls = [];
});

describe('countPrimaryResidencesByLocationIds', () => {
  it('erro do banco propaga em vez de virar mapa vazio', async () => {
    mocks.pages = [{ data: null, error: new Error('permission denied') }];
    await expect(
      residenceService.countPrimaryResidencesByLocationIds(['d1']),
    ).rejects.toThrow('permission denied');
  });

  it('pagina exaustivamente além de 1000 linhas', async () => {
    mocks.pages = [
      { data: Array.from({ length: 1000 }, () => ({ location_id: 'a' })), error: null },
      {
        data: [{ location_id: 'a' }, { location_id: 'a' }, { location_id: 'b' }],
        error: null,
      },
    ];
    const counts = await residenceService.countPrimaryResidencesByLocationIds(['a', 'b']);
    expect(counts.get('a')).toBe(1002);
    expect(counts.get('b')).toBe(1);
    expect(mocks.rangeCalls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it('sem ids retorna vazio sem consultar', async () => {
    const counts = await residenceService.countPrimaryResidencesByLocationIds([]);
    expect(counts.size).toBe(0);
    expect(mocks.rangeCalls).toEqual([]);
  });
});
