/**
 * EVENTS FAVORITES PAGE
 *
 * Página de eventos favoritos do usuário
 * Lista todos os eventos salvos
 *
 * @version 1.0.0
 */

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { motion } from 'framer-motion';
import { MOTION_DURATION_S } from '@/shared/constants/motion';
import { Heart, Home, Sparkles, Trash2 } from 'lucide-react';
import { EventCard } from '../components/EventCard';
import { Button } from '@/shared/components/ui/button';
import { useFavorites } from '../hooks/useFavorites';
import { eventRuntimeService } from '@/core/community-events';
import { mapCommunityEventToEvent } from '../utils/eventAdapters';
import { partitionFavoriteEvents } from '../utils/eventLifecycle';
import type { Event } from '../types';
import { useConfirmActionDialog } from '@/shared/hooks/useConfirmActionDialog';
import { useTerritorialContextOptional } from '@/core/routing/components/TerritorialLayout';
import { useCommunityUrls } from '@/core/routing/hooks/useCommunityUrls';
import {
  countUnavailableFavorites,
  resolveEventsFavoritesPageState,
} from './EventsFavoritesPage.model';

export default function EventsFavoritesPage() {
  const navigate = useNavigate();
  const territorialContext = useTerritorialContextOptional();
  const eventUrls = useCommunityUrls(territorialContext?.resolved);
  const {
    favorites,
    removeFavorite,
    clearFavorites,
    isLoading,
    loadError,
    actionError,
    reloadFavorites,
  } = useFavorites();
  const { confirm, ConfirmDialog } = useConfirmActionDialog();
  const {
    data: events = [],
    isLoading: isLoadingEvents,
    isError: isEventsError,
    isSuccess: isEventsSuccess,
    refetch: refetchEvents,
  } = useQuery({
    queryKey: ['events-favorites', favorites],
    enabled: favorites.length > 0,
    queryFn: async () => {
      // Strict: falha de leitura propaga (erro+retry), null é só inexistente.
      const rows = await Promise.all(
        favorites.map((eventId) => eventRuntimeService.getEventByIdStrict(eventId)),
      );
      return rows.filter(Boolean).map((event) => mapCommunityEventToEvent(event!));
    },
  });

  const favoriteEvents = useMemo(() => {
    return events.filter((event) => favorites.includes(event.id));
  }, [events, favorites]);

  const { active: activeEvents, ended: endedEvents } = useMemo(
    () => partitionFavoriteEvents(favoriteEvents),
    [favoriteEvents],
  );
  // Favorito cujo evento não existe mais: continua salvo e removível, não some preso.
  // Só afirma indisponibilidade com a busca concluída com sucesso.
  const unavailableCount = countUnavailableFavorites({
    favoritesCount: favorites.length,
    loadedEventsCount: favoriteEvents.length,
    eventsQuerySucceeded: isEventsSuccess,
  });
  const pageState = resolveEventsFavoritesPageState({
    isLoadingFavorites: isLoading,
    isLoadingEvents,
    loadError,
    favoritesCount: favorites.length,
  });

  const handleEventClick = (eventId: string) => {
    navigate(eventUrls.eventDetail(eventId));
  };

  const handleRemoveFavorite = (eventId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    void removeFavorite(eventId);
  };

  const handleClearAll = async () => {
    const confirmed = await confirm({
      title: 'Limpar favoritos?',
      description: 'Todos os eventos salvos serao removidos da sua lista de favoritos.',
      confirmLabel: 'Limpar favoritos',
      variant: 'destructive',
    });

    if (confirmed) {
      await clearFavorites();
    }
  };

  return (
    <>
      {/* SEO */}
      <Helmet>
        <title>Meus Favoritos | Eventos | Achegue-se</title>
        <meta name="description" content="Seus eventos favoritos salvos" />
        <meta name="robots" content="noindex" />
      </Helmet>

      {/* Page Container */}
      <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted/20">
        {/* Breadcrumbs */}
        <div className="border-b border-border/50 bg-background/80 backdrop-blur-sm">
          <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
            <nav aria-label="Você está em" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Link to="/" className="flex items-center gap-1 transition-colors hover:text-foreground">
                <Home aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Início</span>
              </Link>
              <span aria-hidden="true">/</span>
              <Link to={eventUrls.events} className="transition-colors hover:text-foreground">
                Eventos
              </Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page" className="font-medium text-foreground">Favoritos</span>
            </nav>
          </div>
        </div>

        {/* Header */}
        <section className="border-b border-border/50 bg-gradient-to-br from-primary/5 via-purple-500/5 to-pink-500/5">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: MOTION_DURATION_S.deliberate }}
              className="text-center"
            >
              {/* Icon */}
              <div className="mb-4 flex justify-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-primary to-purple-600 shadow-lg">
                  <Heart aria-hidden="true" className="h-8 w-8 fill-white text-white" />
                </div>
              </div>

              {/* Title */}
              <h1 className="mb-3 text-3xl font-bold text-foreground sm:text-4xl">
                Meus Favoritos
              </h1>

              {/* Subtitle */}
              <p className="mx-auto max-w-2xl text-muted-foreground">
                {pageState === 'load-error'
                  ? 'Não foi possível carregar seus favoritos'
                  : favorites.length === 0
                    ? 'Você ainda não tem eventos favoritos'
                    : isEventsError
                      ? `${favorites.length} ${favorites.length === 1 ? 'evento salvo' : 'eventos salvos'}`
                      : `${activeEvents.length} ${activeEvents.length === 1 ? 'evento ativo salvo' : 'eventos ativos salvos'}${endedEvents.length > 0 ? ` · ${endedEvents.length} encerrado${endedEvents.length === 1 ? '' : 's'}` : ''}`}
              </p>

              {/* Clear All Button */}
              {favorites.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                  className="mt-6"
                >
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleClearAll}
                    className="gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                    Limpar todos
                  </Button>
                </motion.div>
              )}
            </motion.div>
          </div>
        </section>

        {/* Content */}
        <section className="py-12">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            {pageState === 'loading' ? (
              <div role="status" aria-label="Carregando favoritos" className="flex items-center justify-center py-12">
                <div aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
              </div>
            ) : pageState === 'load-error' ? (
              <div role="alert" className="flex flex-col items-center justify-center py-12 text-center">
                <h2 className="mb-2 text-xl font-semibold text-foreground">
                  Não foi possível carregar seus favoritos
                </h2>
                <p className="mb-6 text-muted-foreground">
                  Isso não significa que você não tem favoritos salvos. Tente novamente.
                </p>
                <Button onClick={reloadFavorites}>Tentar novamente</Button>
              </div>
            ) : pageState === 'empty' ? (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col items-center justify-center py-12 text-center"
              >
                <div className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-muted">
                  <Heart aria-hidden="true" className="h-12 w-12 text-muted-foreground" />
                </div>
                <h2 className="mb-2 text-xl font-semibold text-foreground">
                  Nenhum favorito ainda
                </h2>
                <p className="mb-6 text-muted-foreground">
                  Comece a salvar eventos que você gosta para vê-los aqui
                </p>
                <Button onClick={() => navigate(eventUrls.events)} className="gap-2">
                  <Sparkles aria-hidden="true" className="h-4 w-4" />
                  Explorar eventos
                </Button>
              </motion.div>
            ) : (
              <div className="space-y-12">
                {loadError && (
                  <div role="alert" className="flex flex-col items-center gap-3 text-center">
                    <p className="text-sm text-muted-foreground">
                      Não foi possível atualizar seus favoritos; mostrando a última lista conhecida.
                    </p>
                    <Button variant="outline" size="sm" onClick={reloadFavorites}>
                      Tentar novamente
                    </Button>
                  </div>
                )}
                {isEventsError && (
                  <div role="alert" className="flex flex-col items-center gap-3 text-center">
                    <p className="text-sm text-muted-foreground">
                      Não foi possível carregar os eventos favoritos agora. Eles continuam salvos.
                    </p>
                    <Button variant="outline" size="sm" onClick={() => void refetchEvents()}>
                      Tentar novamente
                    </Button>
                  </div>
                )}
                {actionError && (
                  <p role="alert" className="text-center text-sm text-destructive">
                    {actionError}
                  </p>
                )}
                {[
                  { id: 'favoritos-ativos', title: 'Próximos e acontecendo', items: activeEvents },
                  { id: 'favoritos-encerrados', title: 'Encerrados e cancelados', items: endedEvents },
                ]
                  .filter((section) => section.items.length > 0)
                  .map((section) => (
                    <section key={section.id} aria-labelledby={section.id}>
                      <h2 id={section.id} className="mb-4 text-xl font-semibold text-foreground">
                        {section.title}
                      </h2>
                      <ul className="grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
                        {section.items.map((event: Event, index: number) => (
                          <motion.li
                            key={event.id}
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: MOTION_DURATION_S.slow, delay: index * 0.05 }}
                            className="group relative"
                          >
                            <EventCard event={event} variant="default" onClick={section.id === 'favoritos-ativos' ? handleEventClick : undefined} />
                            <button
                              type="button"
                              onClick={(e) => handleRemoveFavorite(event.id, e)}
                              aria-label={`Remover ${event.title} dos favoritos`}
                              className="absolute right-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-destructive/90 text-white opacity-0 shadow-lg backdrop-blur-sm transition-all hover:bg-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white group-hover:opacity-100 group-focus-within:opacity-100"
                            >
                              <Trash2 aria-hidden="true" className="h-4 w-4" />
                            </button>
                          </motion.li>
                        ))}
                      </ul>
                    </section>
                  ))}
                {unavailableCount > 0 && (
                  <p role="status" className="text-center text-sm text-muted-foreground">
                    {unavailableCount} {unavailableCount === 1 ? 'favorito não está' : 'favoritos não estão'} mais
                    disponível{unavailableCount === 1 ? '' : 's'} — use “Limpar todos” para removê
                    {unavailableCount === 1 ? '-lo' : '-los'} da lista.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
      <ConfirmDialog />
    </>
  );
}
