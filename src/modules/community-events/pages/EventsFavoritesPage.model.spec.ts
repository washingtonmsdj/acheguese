import { describe, expect, it } from 'vitest';
import {
  countUnavailableFavorites,
  resolveEventsFavoritesPageState,
} from './EventsFavoritesPage.model';

const base = {
  isLoadingFavorites: false,
  isLoadingEvents: false,
  loadError: false,
  favoritesCount: 0,
};

describe('resolveEventsFavoritesPageState (onda 289B)', () => {
  it('erro de carga sem ids conhecidos é load-error, nunca empty', () => {
    expect(resolveEventsFavoritesPageState({ ...base, loadError: true })).toBe('load-error');
  });

  it('vazio só com carga concluída sem erro', () => {
    expect(resolveEventsFavoritesPageState(base)).toBe('empty');
  });

  it('erro com lista conhecida mantém list (stale com alerta)', () => {
    expect(
      resolveEventsFavoritesPageState({ ...base, loadError: true, favoritesCount: 2 }),
    ).toBe('list');
  });

  it('loading precede erro e vazio', () => {
    expect(
      resolveEventsFavoritesPageState({ ...base, isLoadingFavorites: true, loadError: true }),
    ).toBe('loading');
    expect(resolveEventsFavoritesPageState({ ...base, isLoadingEvents: true })).toBe('loading');
  });
});

describe('countUnavailableFavorites (onda 289B)', () => {
  it('só conta indisponível com busca bem-sucedida', () => {
    expect(
      countUnavailableFavorites({
        favoritesCount: 3,
        loadedEventsCount: 1,
        eventsQuerySucceeded: true,
      }),
    ).toBe(2);
  });

  it('erro/carregando não rotula favorito como excluído', () => {
    expect(
      countUnavailableFavorites({
        favoritesCount: 3,
        loadedEventsCount: 0,
        eventsQuerySucceeded: false,
      }),
    ).toBe(0);
  });

  it('nunca negativo', () => {
    expect(
      countUnavailableFavorites({
        favoritesCount: 1,
        loadedEventsCount: 2,
        eventsQuerySucceeded: true,
      }),
    ).toBe(0);
  });
});
