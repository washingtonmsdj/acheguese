import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getFavoriteEventIds = vi.fn();
const addFavorite = vi.fn();
const removeFavorite = vi.fn();
const clearFavorites = vi.fn();

vi.mock('@/core/session', () => ({
  useSessionContext: () => ({ activeProfile: { id: 'profile-1' } }),
}));

vi.mock('@/core/community-events/services/EventEngagementService', () => ({
  EventEngagementService: {
    getFavoriteEventIds: (...args: unknown[]) => getFavoriteEventIds(...args),
    addFavorite: (...args: unknown[]) => addFavorite(...args),
    removeFavorite: (...args: unknown[]) => removeFavorite(...args),
    clearFavorites: (...args: unknown[]) => clearFavorites(...args),
  },
}));

import { useFavorites } from './useFavorites';

describe('useFavorites erro honesto (onda 289B)', () => {
  beforeEach(() => {
    getFavoriteEventIds.mockReset();
    addFavorite.mockReset();
    removeFavorite.mockReset();
    clearFavorites.mockReset();
  });

  it('falha de carga sinaliza loadError sem fingir lista vazia confirmada', async () => {
    getFavoriteEventIds.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useFavorites());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.loadError).toBe(true);
    expect(result.current.favorites).toEqual([]);
  });

  it('reload após erro recupera a lista e limpa loadError', async () => {
    getFavoriteEventIds
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(['event-1']);
    const { result } = renderHook(() => useFavorites());

    await waitFor(() => expect(result.current.loadError).toBe(true));
    act(() => result.current.reloadFavorites());

    await waitFor(() => expect(result.current.favorites).toEqual(['event-1']));
    expect(result.current.loadError).toBe(false);
  });

  it('com loadError, addFavorite não salva às cegas', async () => {
    getFavoriteEventIds.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useFavorites());

    await waitFor(() => expect(result.current.loadError).toBe(true));
    await act(async () => {
      await result.current.addFavorite('event-9');
    });

    expect(addFavorite).not.toHaveBeenCalled();
    expect(result.current.favorites).toEqual([]);
    expect(result.current.actionError).toMatch(/confirmar seus favoritos/i);
  });

  it('falha ao remover faz rollback e expõe actionError', async () => {
    getFavoriteEventIds.mockResolvedValue(['event-1', 'event-2']);
    removeFavorite.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useFavorites());

    await waitFor(() => expect(result.current.favorites).toEqual(['event-1', 'event-2']));
    await act(async () => {
      await result.current.removeFavorite('event-1');
    });

    expect(result.current.favorites).toEqual(['event-1', 'event-2']);
    expect(result.current.actionError).toMatch(/remover este favorito/i);
  });

  it('falha ao limpar restaura lista e expõe actionError', async () => {
    getFavoriteEventIds.mockResolvedValue(['event-1']);
    clearFavorites.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useFavorites());

    await waitFor(() => expect(result.current.favorites).toEqual(['event-1']));
    await act(async () => {
      await result.current.clearFavorites();
    });

    expect(result.current.favorites).toEqual(['event-1']);
    expect(result.current.actionError).toMatch(/limpar seus favoritos/i);
  });
});
