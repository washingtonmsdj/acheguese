import { beforeEach, describe, expect, it, vi } from 'vitest';

const orderMock = vi.fn();
vi.mock('@/integrations/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ order: () => ({ order: () => ({ range: orderMock }) }) }) }) }),
    }),
  },
}));
vi.mock('../gastronomy.queries', () => ({
  getGastronomyBusiness: vi.fn(),
  getGastronomyBusinesses: vi.fn(),
}));
vi.mock('../resolveGastronomyBusinessId', () => ({
  resolveGastronomyBusinessId: vi.fn(async (id: string) => id),
}));
vi.mock('@/core/business/services/OpeningHoursService', () => ({
  OpeningHoursService: {},
}));
vi.mock('@/core/media', () => ({ resolveMediaAssetSource: vi.fn() }));

import { getMenusByBusiness } from '../menu.queries';

const BUSINESS_ID = '123e4567-e89b-42d3-a456-426614174000';

describe('getMenusByBusiness erro != vazio (onda 289)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('erro do Supabase propaga em vez de retornar []', async () => {
    orderMock.mockResolvedValue({ data: null, error: { message: 'boom' } });
    await expect(getMenusByBusiness(BUSINESS_ID)).rejects.toThrow('boom');
  });

  it('sem menus retorna [] (vazio real)', async () => {
    orderMock.mockResolvedValue({ data: [], error: null });
    await expect(getMenusByBusiness(BUSINESS_ID)).resolves.toEqual([]);
  });
});
