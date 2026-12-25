export type EventsFavoritesPageState = 'loading' | 'load-error' | 'empty' | 'list';

export interface EventsFavoritesPageInput {
  isLoadingFavorites: boolean;
  isLoadingEvents: boolean;
  loadError: boolean;
  favoritesCount: number;
}

/**
 * Erro de carga com lista desconhecida nunca vira "nenhum favorito":
 * só é vazio quando a carga concluiu sem erro e retornou zero ids.
 * Com ids conhecidos (stale), a lista continua visível com alerta.
 */
export function resolveEventsFavoritesPageState(
  input: EventsFavoritesPageInput,
): EventsFavoritesPageState {
  if (input.isLoadingFavorites || input.isLoadingEvents) return 'loading';
  if (input.loadError && input.favoritesCount === 0) return 'load-error';
  if (input.favoritesCount === 0) return 'empty';
  return 'list';
}

/**
 * Favorito "indisponível" só pode ser afirmado quando a busca dos eventos
 * concluiu com sucesso e o id não voltou. Em erro/carregando, a contagem
 * é desconhecida — retornar 0 evita rotular falha de rede como exclusão.
 */
export function countUnavailableFavorites(input: {
  favoritesCount: number;
  loadedEventsCount: number;
  eventsQuerySucceeded: boolean;
}): number {
  if (!input.eventsQuerySucceeded) return 0;
  return Math.max(0, input.favoritesCount - input.loadedEventsCount);
}
