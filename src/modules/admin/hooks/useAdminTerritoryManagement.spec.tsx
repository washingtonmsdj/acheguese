/**
 * Onda 292A — admin território: erro de métricas != vazio e toggles de flag
 * com onError (antes: métricas falhavam em silêncio virando 0/desligado na
 * página; toggleLocationFlag/GroupFlag eram async soltos sem feedback).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const mocks = vi.hoisted(() => ({
  fetchTerritoryTree: vi.fn(),
  updateMetadataFlag: vi.fn(),
  countPrimaryResidencesByLocationIds: vi.fn(),
  getEffectiveRollout: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('@/core/territorial', () => ({
  TerritorialManagementService: {
    fetchTerritoryTree: mocks.fetchTerritoryTree,
    updateMetadataFlag: mocks.updateMetadataFlag,
    toggleLocationSelector: vi.fn(),
    toggleGroupSelector: vi.fn(),
  },
}));
vi.mock('@/core/residence/services/ResidenceService', () => ({
  residenceService: {
    countPrimaryResidencesByLocationIds: mocks.countPrimaryResidencesByLocationIds,
  },
}));
vi.mock('@/core/rollout/services/RolloutService', () => ({
  RolloutService: class {
    getEffectiveRollout = mocks.getEffectiveRollout;
  },
}));
vi.mock('@/core/rollout/repositories/createRolloutRepository', () => ({
  createRolloutRepository: () => ({}),
}));
vi.mock('@/core/location/repositories/createLocationRepository', () => ({
  createLocationRepository: () => ({}),
}));
vi.mock('@/core/community/services', () => ({
  communityRolloutService: { setCommunityEnabled: vi.fn() },
}));
vi.mock('sonner', () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));
vi.mock('@/shared/utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { useAdminTerritoryManagement } from './useAdminTerritoryManagement';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetchTerritoryTree.mockResolvedValue({
    locations: [{ id: 'd1', type: 'district', name: 'Bairro', slug: 'bairro', status: 'active' }],
    groups: [],
    groupMembers: new Map(),
  });
  mocks.getEffectiveRollout.mockResolvedValue({
    effective_rollout: { status: 'active', source: 'location' },
  });
});

describe('useAdminTerritoryManagement — métricas', () => {
  it('falha nas métricas expõe erro (não vira vazio silencioso)', async () => {
    mocks.countPrimaryResidencesByLocationIds.mockRejectedValue(new Error('db down'));
    const { result } = renderHook(() => useAdminTerritoryManagement(), { wrapper });
    await waitFor(() => expect(result.current.districtCommunityMetricsError).toBeTruthy());
    expect(result.current.districtCommunityMetrics.size).toBe(0);
    expect(result.current.isLoadingDistrictCommunityMetrics).toBe(false);
  });

  it('sucesso popula métricas reais', async () => {
    mocks.countPrimaryResidencesByLocationIds.mockResolvedValue(new Map([['d1', 7]]));
    const { result } = renderHook(() => useAdminTerritoryManagement(), { wrapper });
    await waitFor(() => expect(result.current.districtCommunityMetrics.get('d1')).toBeTruthy());
    expect(result.current.districtCommunityMetrics.get('d1')).toEqual({
      residentsCount: 7,
      isCommunityEnabled: true,
      source: 'location',
    });
    expect(result.current.districtCommunityMetricsError).toBeNull();
  });
});

describe('useAdminTerritoryManagement — toggles de flag', () => {
  beforeEach(() => {
    mocks.countPrimaryResidencesByLocationIds.mockResolvedValue(new Map());
  });

  it('falha no toggle de location mostra toast.error e nenhum sucesso', async () => {
    mocks.updateMetadataFlag.mockRejectedValue(new Error('rls denied'));
    const { result } = renderHook(() => useAdminTerritoryManagement(), { wrapper });
    await waitFor(() => expect(result.current.locations).toHaveLength(1));
    act(() => result.current.toggleLocationFlag('d1', 'is_navigable', true));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.updateMetadataFlag).toHaveBeenCalledWith('locations', 'd1', 'is_navigable', false);
  });

  it('falha no toggle de grupo mostra toast.error', async () => {
    mocks.updateMetadataFlag.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useAdminTerritoryManagement(), { wrapper });
    await waitFor(() => expect(result.current.locations).toHaveLength(1));
    act(() => result.current.toggleGroupFlag('g1', 'is_landing_enabled', false));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.updateMetadataFlag).toHaveBeenCalledWith(
      'territorial_groups',
      'g1',
      'is_landing_enabled',
      true,
    );
  });

  it('sucesso no toggle mostra toast.success', async () => {
    mocks.updateMetadataFlag.mockResolvedValue(undefined);
    const { result } = renderHook(() => useAdminTerritoryManagement(), { wrapper });
    await waitFor(() => expect(result.current.locations).toHaveLength(1));
    act(() => result.current.toggleLocationFlag('d1', 'is_landing_enabled', false));
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('Visibilidade atualizada'));
    expect(mocks.toastError).not.toHaveBeenCalled();
  });
});
