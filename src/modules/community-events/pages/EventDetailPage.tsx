/**
 * Event detail page
 * 
 * Pagina de detalhes de evento
 * Inspirada em Sympla, Eventbrite e plataformas profissionais
 * 
 * Features:
 * - Hero impactante com banner
 * - Secao de ingressos/inscricoes
 * - Descricao rica
 * - Programacao/agenda
 * - Mapa e localizacao
 * - Galeria de fotos
 * - FAQ
 * - Eventos relacionados
 * - CTA sticky
 * - Compartilhamento social
 * - SEO otimizado
 * - Performance AAA
 * 
 */

import { useEffect, useRef, useState } from 'react';
import { scrollBehavior } from "@/shared/components/motion/reducedMotion";
import { resolveAvatarSource } from "@/shared/media/avatarSource";

/** Schema.org Offer de evento gratuito: preco zero e semantica, nao preco de catalogo. */
const SCHEMA_FREE_OFFER_PRICE = 0;
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { moduleSeoRobots } from '@/core/routing/seo/territorialSeoPolicy';
import { generateBreadcrumbSchema } from '@/shared/utils/seo/jsonLd';
import { motion } from 'framer-motion';
import { MOTION_DURATION_S } from '@/shared/constants/motion';
import { 
  MapPin, 
  Image as ImageIcon, 
  HelpCircle, 
  Calendar,
  Share2,
  Heart,
  Bookmark,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  RefreshCw
} from 'lucide-react';
import { EventHero } from '../components/EventHero';
import { EventTickets } from '../components/EventTickets';
import { EventDescription } from '../components/EventDescription';
import { EventSchedule } from '../components/EventSchedule';
import { EventCTA } from '../components/EventCTA';
import { EventNotFound } from '../components/EventNotFound';
import { EventGallery } from '../components/EventGallery';
import { EventFAQ } from '../components/EventFAQ';
import { EventShareModal } from '../components/EventShareModal';
import { EventRelated } from '../components/EventRelated';
import { EventsReadErrorBanner } from '../components/EventsReadErrorBanner';
import { EventReviews } from '../components/EventReviews';
import { EventCheckin } from '../components/EventCheckin';
import { Button } from '@/shared/components/ui/button';
import { useToast } from '@/shared/hooks/use-toast';
import { useSessionContext } from '@/core/session';
import { useFavorites } from '../hooks/useFavorites';
import { cn } from '@/shared/utils/cn';
import { buildGoogleMapsSearchUrl } from '@/shared/utils/contactLinks';
import { openSafeExternalUrl } from '@/shared/utils/safeRedirect';
import { eventRuntimeService } from '@/core/community-events';
import { mapCommunityEventToEvent } from '../utils/eventAdapters';
import { useConfirmActionDialog } from '@/shared/hooks/useConfirmActionDialog';
import { EventEngagementService } from '@/core/community-events/services/EventEngagementService';
import { useTerritorialContextOptional } from '@/core/routing/components/TerritorialLayout';
import { useCommunityUrls } from '@/core/routing/hooks/useCommunityUrls';
import { buildPublicAbsoluteUrl } from '@/shared/config/publicAppOrigin';

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export default function EventDetailPage() {
  const { eventId } = useParams();
  const ticketsSectionRef = useRef<HTMLElement | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [isParticipating, setIsParticipating] = useState(false);
  // Erro de carga != nao-participante (onda 283B): sem isto a pagina
  // oferecia reinscricao a quem ja tinha vaga.
  const [participationLoadError, setParticipationLoadError] = useState(false);
  const [participationRetry, setParticipationRetry] = useState(0);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const { isFavorited, toggleFavorite } = useFavorites();
  const { toast } = useToast();
  const { activeProfile } = useSessionContext();
  const territorialContext = useTerritorialContextOptional();
  const eventUrls = useCommunityUrls(territorialContext?.resolved);
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialog } = useConfirmActionDialog();

  const {
    data: event,
    isError: isEventError,
    isLoading,
    refetch: refetchEvent,
  } = useQuery({
    queryKey: ['event-detail-ssot', eventId],
    queryFn: async () => {
      if (!eventId) return null;
      const row = await eventRuntimeService.getPublicEventByIdStrict(eventId);
      return row ? mapCommunityEventToEvent(row) : null;
    },
  });
  const {
    data: relatedEvents = [],
    isError: isRelatedError,
    refetch: refetchRelated,
  } = useQuery({
    queryKey: ['event-related-ssot', event?.category, event?.id],
    enabled: Boolean(event?.category),
    queryFn: async () => {
      const rows = await eventRuntimeService.getEvents({
        category: event?.category,
        upcoming: true,
      });
      return rows.map(mapCommunityEventToEvent).filter((candidate) => candidate.id !== event?.id);
    },
  });
  const {
    data: eventReviews = [],
    isError: isReviewsError,
    isLoading: isReviewsLoading,
    refetch: refetchReviews,
  } = useQuery({
    queryKey: ['event-reviews', event?.id],
    enabled: Boolean(event?.id),
    queryFn: async () => {
      if (!event?.id) return [];
      return EventEngagementService.getReviews(event.id);
    },
  });

  useEffect(() => {
    let mounted = true;

    async function loadParticipationState() {
      if (!event?.id || !activeProfile?.id) {
        if (mounted) {
          setIsParticipating(false);
          setParticipationLoadError(false);
        }
        return;
      }

      try {
        const participating = await eventRuntimeService.isParticipating(
          event.id,
          activeProfile.id
        );
        if (mounted) {
          setIsParticipating(participating);
          setParticipationLoadError(false);
        }
      } catch {
        if (mounted) setParticipationLoadError(true);
      }
    }

    loadParticipationState();

    return () => {
      mounted = false;
    };
  }, [event?.id, activeProfile?.id, participationRetry]);

  if (isLoading) {
    return <div className="min-h-[40vh] animate-pulse bg-muted/30" />;
  }

  if (isEventError) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center px-4 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10">
          <AlertTriangle className="h-8 w-8 text-destructive" />
        </div>
        <h1 className="mb-2 text-xl font-semibold text-foreground">
          Não foi possível carregar este evento
        </h1>
        <p className="mb-5 max-w-md text-sm text-muted-foreground">
          O serviço de eventos está indisponível no momento. Tente novamente em instantes.
        </p>
        <Button
          variant="outline"
          className="gap-2"
          onClick={() => {
            void refetchEvent();
          }}
        >
          <RefreshCw className="h-4 w-4" />
          Tentar novamente
        </Button>
      </div>
    );
  }

  // Show 404 only when the strict read completed without a runtime error.
  if (!event) {
    return <EventNotFound eventId={eventId} />;
  }

  const hasFreeTickets = event.tickets.some((ticket) => ticket.is_free);
  const availableFreeTicket = event.tickets.find(
    (ticket) =>
      ticket.is_free &&
      ticket.status === 'disponivel' &&
      (ticket.quantity_available === null || ticket.quantity_available > 0),
  );
  const hasPaidAvailability = event.tickets.some(
    (ticket) =>
      !ticket.is_free &&
      ticket.status === 'disponivel' &&
      (ticket.quantity_available === null || ticket.quantity_available > 0),
  );
  const isFreeRegistrationSoldOut = hasFreeTickets && !availableFreeTicket;
  const eventIsFavorited = isFavorited(event.id);
  const eventDetailUrl = eventUrls.eventDetail(event.id);

  const handleFavorite = () => {
    if (!activeProfile?.id) {
      toast({
        title: 'Faca login para salvar',
        description: 'Entre com sua conta para salvar este evento.',
        variant: 'destructive',
      });
      return;
    }

    void toggleFavorite(event.id);
  };

  const handleShare = () => {
    setShowShareModal(true);
  };

  const handleSelectTicket = (ticketId: string) => {
    if (isRegistering || isCancelling) {
      return;
    }
    if (participationLoadError) {
      toast({
        title: 'Inscricao indisponivel',
        description: 'Nao foi possivel confirmar sua participacao. Tente novamente.',
        variant: 'destructive',
      });
      return;
    }

    const selectedTicket = event.tickets.find((ticket) => ticket.id === ticketId);
    if (!selectedTicket) {
      toast({
        title: 'Ingresso indisponivel',
        description: 'Nao foi possivel selecionar este ingresso agora.',
        variant: 'destructive',
      });
      return;
    }

    if (!selectedTicket.is_free) {
      toast({
        title: 'Venda de ingresso indisponivel',
        description: 'Ingressos pagos ainda nao possuem checkout no Achegue-se.',
        variant: 'destructive',
      });
      return;
    }

    if (!activeProfile?.id) {
      toast({
        title: 'Faca login para garantir vaga',
        description: 'Entre com sua conta para concluir a inscricao no evento.',
        variant: 'destructive',
      });
      return;
    }

    if (isParticipating) {
      toast({
        title: 'Inscricao ja confirmada',
        description: 'Voce ja esta inscrito neste evento.',
      });
      return;
    }

    setIsRegistering(true);

    eventRuntimeService
      .joinEvent(event.id, activeProfile.id)
      .then(async () => {
        setIsParticipating(true);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['event-detail-ssot', eventId] }),
          queryClient.invalidateQueries({ queryKey: ['event-related-ssot'] }),
          queryClient.invalidateQueries({ queryKey: ['events-organizer-dashboard'] }),
        ]);

        toast({
          title: 'Vaga garantida',
          description: `${selectedTicket.name} confirmado para este evento.`,
        });
      })
      .catch((error: unknown) => {
        toast({
          title: 'Falha ao confirmar inscricao',
          description:
            error instanceof Error
              ? error.message
              : 'Nao foi possivel concluir sua inscricao agora.',
          variant: 'destructive',
        });
      })
      .finally(() => {
        setIsRegistering(false);
      });
  };

  const handleCTAAction = () => {
    if (isRegistering || isCancelling || participationLoadError) {
      return;
    }

    if (isParticipating) {
      toast({
        title: 'Inscricao ja confirmada',
        description: 'Voce ja esta inscrito neste evento.',
      });
      return;
    }

    if (!availableFreeTicket) {
      ticketsSectionRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
      toast({
        title: hasPaidAvailability ? 'Compra indisponivel no app' : 'Sem vagas no momento',
        description: hasPaidAvailability
          ? 'Os ingressos pagos deste evento sao apenas informativos enquanto nao houver checkout integrado.'
          : 'Este evento esta sem inscricoes gratuitas disponiveis.',
        variant: 'destructive',
      });
      return;
    }

    ticketsSectionRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    handleSelectTicket(availableFreeTicket.id);
  };

  const handleCancelRegistration = async () => {
    if (!activeProfile?.id || !isParticipating || isRegistering || isCancelling) {
      return;
    }

    const confirmed = await confirm({
      title: 'Cancelar inscricao?',
      description: 'Sua vaga sera liberada para outras pessoas e voce precisara se inscrever novamente para participar.',
      confirmLabel: 'Cancelar inscricao',
      variant: 'destructive',
    });
    if (!confirmed) {
      return;
    }

    setIsCancelling(true);

    eventRuntimeService
      .leaveEvent(event.id, activeProfile.id)
      .then(async () => {
        setIsParticipating(false);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['event-detail-ssot', eventId] }),
          queryClient.invalidateQueries({ queryKey: ['event-related-ssot'] }),
          queryClient.invalidateQueries({ queryKey: ['events-organizer-dashboard'] }),
        ]);

        toast({
          title: 'Inscricao cancelada',
          description: 'Sua vaga foi liberada neste evento.',
        });
      })
      .catch((error: unknown) => {
        toast({
          title: 'Falha ao cancelar inscricao',
          description:
            error instanceof Error
              ? error.message
              : 'Nao foi possivel cancelar sua inscricao agora.',
          variant: 'destructive',
        });
      })
      .finally(() => {
        setIsCancelling(false);
      });
  };

  // Onda SEO 16: robots numa const só — meta e gate do BreadcrumbList
  // standalone leem o mesmo veredito (pausado/finalizado = sem rich result).
  const eventSeoRobots = moduleSeoRobots(
    'events',
    event.status === 'finalizado' || event.status === 'cancelado',
  );

  return (
    <>
      {/* SEO */}
      <Helmet>
        <title>{event.meta_title || event.title}</title>
        <meta name="description" content={event.meta_description || event.short_description} />
        <meta name="keywords" content={event.meta_keywords?.join(', ')} />
        <link rel="canonical" href={buildPublicAbsoluteUrl(eventUrls.eventDetail(event.id))} />
        <meta name="robots" content={eventSeoRobots} />

        {/* Open Graph */}
        <meta property="og:title" content={event.title} />
        <meta property="og:description" content={event.short_description} />
        <meta property="og:image" content={event.cover_image_url || buildPublicAbsoluteUrl('/og-image.png')} />
        <meta property="og:url" content={buildPublicAbsoluteUrl(eventUrls.eventDetail(event.id))} />
        <meta property="og:type" content="event" />

        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={event.title} />
        <meta name="twitter:description" content={event.short_description} />
        <meta name="twitter:image" content={event.cover_image_url || buildPublicAbsoluteUrl('/og-image.png')} />
        {eventSeoRobots.startsWith('index') && (
          <script type="application/ld+json">
            {JSON.stringify(
              generateBreadcrumbSchema([
                { name: 'Início', url: buildPublicAbsoluteUrl('/') },
                { name: 'Eventos', url: buildPublicAbsoluteUrl(eventUrls.events) },
                {
                  name: event.title,
                  url: buildPublicAbsoluteUrl(eventUrls.eventDetail(event.id)),
                },
              ]),
            ).replace(/</g, '\\u003c')}
          </script>
        )}
        <script type="application/ld+json">
          {JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'Event',
            name: event.title,
            description: event.short_description || event.description,
            startDate: event.start_date,
            ...(event.end_date && event.end_date >= event.start_date
              ? { endDate: event.end_date }
              : {}),
            eventStatus:
              event.status === 'cancelado'
                ? 'https://schema.org/EventCancelled'
                : 'https://schema.org/EventScheduled',
            eventAttendanceMode:
              event.location.type === 'online'
                ? 'https://schema.org/OnlineEventAttendanceMode'
                : event.location.type === 'hybrid'
                  ? 'https://schema.org/MixedEventAttendanceMode'
                  : 'https://schema.org/OfflineEventAttendanceMode',
            location:
              event.location.type === 'online'
                ? {
                    '@type': 'VirtualLocation',
                    ...(event.location.online_url
                      ? { url: event.location.online_url }
                      : {}),
                  }
                : {
                    '@type': 'Place',
                    ...(event.location.venue_name
                      ? { name: event.location.venue_name }
                      : {}),
                    address: {
                      '@type': 'PostalAddress',
                      ...(event.location.address
                        ? { streetAddress: event.location.address }
                        : {}),
                      ...(event.location.city
                        ? { addressLocality: event.location.city }
                        : {}),
                      ...(event.location.state
                        ? { addressRegion: event.location.state }
                        : {}),
                      addressCountry: 'BR',
                    },
                  },
            image: event.cover_image_url || buildPublicAbsoluteUrl('/og-image.png'),
            url: buildPublicAbsoluteUrl(eventUrls.eventDetail(event.id)),
            organizer: { '@type': 'Person', name: event.organizer.name },
            ...(event.is_free
              ? {
                  offers: {
                    '@type': 'Offer',
                    price: SCHEMA_FREE_OFFER_PRICE,
                    priceCurrency: 'BRL',
                    availability:
                      event.status === 'cancelado' || event.status === 'finalizado'
                        ? 'https://schema.org/OutOfStock'
                        : 'https://schema.org/InStock',
                  },
                }
              : {}),
          }).replace(/</g, '\\u003c')}
        </script>
      </Helmet>

      {/* Page Container */}
      <div className="min-h-screen bg-background pb-20">
        {/* Hero Section */}
        <EventHero
          event={event}
          onFavorite={handleFavorite}
          onShare={handleShare}
          isFavorited={eventIsFavorited}
        />

        {/* Main Content */}
        <div className="mx-auto max-w-7xl">
          {(isParticipating || isRegistering || isCancelling) && (
            <section className="pt-8">
              <div className="mx-auto max-w-4xl px-4 sm:px-6">
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
                    <div>
                      <p className="text-sm font-semibold text-emerald-700">
                        {isRegistering
                          ? 'Confirmando sua inscricao...'
                          : isCancelling
                          ? 'Cancelando inscricao...'
                          : 'Inscricao confirmada'}
                      </p>
                      <p className="text-sm text-emerald-700/90">
                        {isRegistering
                          ? 'Estamos finalizando sua vaga neste evento.'
                          : isCancelling
                          ? 'Estamos processando o cancelamento da sua vaga.'
                          : 'Sua vaga ja esta garantida e registrada para o organizador.'}
                      </p>
                    </div>
                  </div>
                  {isParticipating && !isRegistering && (
                    <div className="mt-4">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleCancelRegistration}
                        disabled={isCancelling}
                        className="border-emerald-600/30 bg-white/60 text-emerald-800 hover:bg-white"
                      >
                        {isCancelling ? 'Cancelando...' : 'Cancelar inscricao'}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {participationLoadError && (
            <section className="pt-8">
              <div className="mx-auto max-w-4xl px-4 sm:px-6">
                <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 sm:p-5">
                  <p className="text-sm font-semibold text-destructive">
                    Nao foi possivel confirmar sua participacao neste evento
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Isso nao significa que voce nao esteja inscrito. A inscricao
                    fica bloqueada ate a verificacao funcionar.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3"
                    onClick={() => setParticipationRetry((value) => value + 1)}
                  >
                    Tentar novamente
                  </Button>
                </div>
              </div>
            </section>
          )}

          {/* Tickets Section */}
          <section ref={ticketsSectionRef}>
            <EventTickets
              tickets={event.tickets}
              isFree={event.is_free}
              onSelectTicket={handleSelectTicket}
              disabled={isParticipating || isRegistering || isCancelling || participationLoadError}
              disabledLabel={
                isRegistering
                  ? 'Processando...'
                  : isCancelling
                  ? 'Cancelando...'
                  : participationLoadError
                  ? 'Inscricao indisponivel'
                  : 'Inscricao confirmada'
              }
            />
          </section>

          {/* Description Section */}
          <EventDescription event={event} />

          {/* Schedule Section */}
          {event.schedule && event.schedule.length > 0 && (
            <EventSchedule schedule={event.schedule} />
          )}

          {/* Gallery Section */}
          {event.gallery && event.gallery.length > 0 && (
            <EventGallery 
              images={event.gallery.map(item => item.url)} 
              title="Galeria de Fotos"
            />
          )}

          {/* FAQ Section */}
          {event.faq && event.faq.length > 0 && (
            <EventFAQ 
              faqs={event.faq.map(item => ({
                question: item.question,
                answer: item.answer
              }))} 
            />
          )}

          {/* Check-in Section */}
          <section className="py-12">
            <div className="mx-auto max-w-4xl px-4 sm:px-6">
              <EventCheckin event={event} />
            </div>
          </section>

          {/* Reviews Section */}
          <EventReviews
            eventId={event.id}
            eventTitle={event.title}
            eventDate={event.start_date}
            reviews={eventReviews}
            reviewsError={isReviewsError}
            reviewsLoading={isReviewsLoading}
            onRetryReviews={() => {
              void refetchReviews();
            }}
            canReview={new Date(event.start_date) < new Date() && Boolean(activeProfile?.id)}
            reviewerProfileId={activeProfile?.id ?? null}
            onSubmitReview={async ({ rating, comment }) => {
              if (!activeProfile?.id) {
                throw new Error('Perfil ativo necessario para avaliar.');
              }

              const savedReview = await EventEngagementService.submitReview({
                eventId: event.id,
                reviewerProfileId: activeProfile.id,
                rating,
                comment,
              });
              await queryClient.invalidateQueries({ queryKey: ['event-reviews', event.id] });
              return savedReview;
            }}
            onMarkHelpful={async (reviewId) => {
              if (!activeProfile?.id) {
                throw new Error('Perfil ativo necessario para marcar utilidade.');
              }

              await EventEngagementService.markReviewHelpful(reviewId, activeProfile.id);
              await queryClient.invalidateQueries({ queryKey: ['event-reviews', event.id] });
            }}
          />

          {/* Location Section */}
          {event.location.type !== 'online' && (
            <section className="py-12 bg-muted/30">
              <div className="mx-auto max-w-4xl px-4 sm:px-6">
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: MOTION_DURATION_S.deliberate }}
                >
                  <div className="mb-8">
                    <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-1.5 text-sm font-semibold text-primary">
                      <MapPin className="h-4 w-4" />
                      Localizacao
                    </div>
                    <h2 className="text-3xl font-bold text-foreground">
                      Como chegar
                    </h2>
                  </div>

                  <div className="rounded-2xl border border-border bg-card p-6">
                    <div className="mb-4">
                      <h3 className="text-lg font-bold text-foreground mb-2">
                        {event.location.venue_name}
                      </h3>
                      <p className="text-muted-foreground">
                        {event.location.address}
                        {event.location.neighborhood && ` - ${event.location.neighborhood}`}
                      </p>
                      <p className="text-sm text-muted-foreground mt-1">
                        {event.location.city}, {event.location.state}
                      </p>
                    </div>

                    {event.location.instructions && (
                      <div className="mb-4 rounded-lg bg-muted/50 p-4">
                        <p className="text-sm text-muted-foreground">
                          {event.location.instructions}
                        </p>
                      </div>
                    )}

                    {event.location.latitude && event.location.longitude && (
                      <Button
                        variant="outline"
                        className="w-full gap-2"
                        onClick={() =>
                          openSafeExternalUrl(
                            buildGoogleMapsSearchUrl(`${event.location.latitude},${event.location.longitude}`),
                            { context: "event-detail-map" },
                          )
                        }
                      >
                        <ExternalLink className="h-4 w-4" />
                        Ver no Google Maps
                      </Button>
                    )}
                  </div>
                </motion.div>
              </div>
            </section>
          )}

          {/* Organizer Section */}
          <section className="py-12">
            <div className="mx-auto max-w-4xl px-4 sm:px-6">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: MOTION_DURATION_S.deliberate }}
              >
                <div className="mb-8">
                  <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-1.5 text-sm font-semibold text-primary">
                    <Calendar className="h-4 w-4" />
                    Organizador
                  </div>
                  <h2 className="text-3xl font-bold text-foreground">
                    Quem esta organizando
                  </h2>
                </div>

                <div className="rounded-2xl border border-border bg-card p-6">
                  <div className="flex items-start gap-4">
                    <img
                      src={resolveAvatarSource(event.organizer.avatar_url) ?? '/placeholder.svg'}
                      alt={event.organizer.name}
                      className="h-16 w-16 rounded-full border-2 border-border object-cover"
                    />
                    <div className="flex-1">
                      <h3 className="text-lg font-bold text-foreground mb-1">
                        {event.organizer.name}
                      </h3>
                      {event.organizer.bio && (
                        <p className="text-sm text-muted-foreground mb-3">
                          {event.organizer.bio}
                        </p>
                      )}
                      {event.organizer.stats && (
                        <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                          <span>{event.organizer.stats.events_created} eventos realizados</span>
                          <span>{event.organizer.stats.total_participants.toLocaleString('pt-BR')} participantes</span>
                          {event.organizer.stats.rating && (
                            <span>Nota {event.organizer.stats.rating.toFixed(1)}</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          </section>

          {/* Related Events Section: erro != "sem relacionados" */}
          {isRelatedError && (
            <EventsReadErrorBanner
              message="Não foi possível carregar os eventos relacionados."
              hasStaleData={relatedEvents.length > 0}
              onRetry={() => {
                void refetchRelated();
              }}
            />
          )}
          <EventRelated
            currentEvent={event}
            events={relatedEvents}
            eventsUrl={eventUrls.events}
            getEventUrl={eventUrls.eventDetail}
            maxEvents={4}
          />
        </div>

        {/* Share Modal */}
        <EventShareModal
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          eventTitle={event.title}
          eventUrl={eventDetailUrl}
          eventDescription={event.short_description}
        />

        {/* Sticky CTA: somente inscricao interna gratuita no MVP. */}
        {hasFreeTickets && (
          <EventCTA
            cta={{
              type: 'register',
              label: isRegistering
                ? 'Processando inscricao...'
                : isCancelling
                ? 'Cancelando inscricao...'
                : participationLoadError
                ? 'Inscricao indisponivel'
                : isParticipating
                ? 'Inscricao confirmada'
                : 'Inscricao gratuita',
              action: '/register',
              enabled: true
            }}
            isFree
            isSoldOut={isFreeRegistrationSoldOut}
            disabled={isParticipating || isRegistering || isCancelling || participationLoadError}
            onAction={handleCTAAction}
          />
        )}
      </div>
      <ConfirmDialog />
    </>
  );
}
