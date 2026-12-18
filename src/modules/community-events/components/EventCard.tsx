/**
 * Event card
 * 
 * Card premium para listagem de eventos
 * Design inspirado em Sympla/Eventbrite
 * 
 */

import { motion } from 'framer-motion';
import { MOTION_DURATION_S } from '@/shared/constants/motion';
import { 
  Calendar, 
  MapPin, 
  Users, 
  Heart, 
  Bookmark,
  TrendingUp,
  Sparkles,
  CheckCircle2,
  Video,
  ArrowRight
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { cn } from '@/shared/utils/cn';
import { format } from 'date-fns';
import { ptBR } from '@/shared/utils/dateLocale';
import type { Event } from '../types';
import { eventLifecycle } from '../utils/eventLifecycle';
import { resolveAvatarSource } from "@/shared/media/avatarSource";

interface EventCardProps {
  event: Event;
  variant?: 'default' | 'compact' | 'featured';
  onFavorite?: (eventId: string) => void;
  onClick?: (eventId: string) => void;
  isFavorited?: boolean;
  className?: string;
}

export function EventCard({ 
  event, 
  variant = 'default',
  onFavorite,
  onClick,
  isFavorited = false,
  className 
}: EventCardProps) {
  const eventDate = new Date(event.start_date);
  const isOnline = event.type === 'online' || event.type === 'hibrido';
  
  const totalCapacity = event.capacity ?? null;
  const availableTickets =
    totalCapacity === null
      ? null
      : Math.max(0, totalCapacity - event.participants_count);
  const occupancyRate =
    totalCapacity !== null && totalCapacity > 0
      ? Math.min((event.participants_count / totalCapacity) * 100, 100)
      : null;
  const isAlmostFull = occupancyRate !== null && occupancyRate >= 80;
  const isSoldOut = availableTickets === 0;

  const handleFavoriteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onFavorite?.(event.id);
  };

  const handleCardClick = () => {
    onClick?.(event.id);
  };

  const lifecycle = eventLifecycle(event);
  const lifecycleLabel =
    lifecycle === 'cancelado' ? 'Cancelado'
    : lifecycle === 'encerrado' ? 'Encerrado'
    : lifecycle === 'data-invalida' ? 'Data a confirmar'
    : null;
  const dateValid = Number.isFinite(eventDate.getTime());
  const formatDate = (pattern: string) =>
    dateValid ? format(eventDate, pattern, { locale: ptBR }) : 'Data a confirmar';

  // Teclado: o título é botão real (Enter/Espaço nativos, foco visível).
  // Artigo com role=link contendo o botão favorito seria ARIA inválido.
  const renderTitle = () =>
    onClick ? (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleCardClick();
        }}
        aria-label={`Ver detalhes de ${event.title}${lifecycleLabel ? ` (${lifecycleLabel.toLowerCase()})` : ''}`}
        className="rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        {event.title}
      </button>
    ) : (
      event.title
    );

  const favoriteButton = (className: string, iconClassName: string) =>
    onFavorite ? (
      <button
        type="button"
        onClick={handleFavoriteClick}
        aria-pressed={isFavorited}
        aria-label={isFavorited ? `Remover ${event.title} dos favoritos` : `Salvar ${event.title} nos favoritos`}
        className={className}
      >
        <Heart aria-hidden="true" className={cn(iconClassName, isFavorited ? "fill-red-500 text-red-500" : "text-white")} />
      </button>
    ) : null;

  // ============================================================================
  // FEATURED VARIANT
  // ============================================================================
  
  if (variant === 'featured') {
    return (
      <motion.article
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        whileHover={{ y: -8 }}
        transition={{ duration: MOTION_DURATION_S.slow }}
        onClick={handleCardClick}
        className={cn(
          "group relative cursor-pointer overflow-hidden rounded-3xl border border-border bg-card shadow-xl transition-all hover:border-primary/50 hover:shadow-2xl",
          className
        )}
      >
        {/* Image */}
        <div className="relative aspect-[21/9] overflow-hidden">
          <img
            src={event.cover_image_url}
            alt={event.title}
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
          
          {/* Badges */}
          <div className="absolute left-6 top-6 flex flex-wrap gap-2">
            <Badge className="bg-primary/90 text-primary-foreground backdrop-blur-sm border-0">
              {event.category}
            </Badge>
            {event.is_free && (
              <Badge className="bg-green-500/90 text-white backdrop-blur-sm border-0 gap-1">
                <Sparkles aria-hidden="true" className="h-3 w-3" />
                Gratuito
              </Badge>
            )}
            {lifecycleLabel && (
              <Badge className="bg-zinc-800/90 text-white backdrop-blur-sm border-0">
                {lifecycleLabel}
              </Badge>
            )}
            {isAlmostFull && !isSoldOut && !lifecycleLabel && (
              <Badge className="bg-amber-500/90 text-white backdrop-blur-sm border-0 animate-pulse">
                Ultimas vagas
              </Badge>
            )}
          </div>

          {favoriteButton("absolute right-6 top-6 flex h-11 w-11 items-center justify-center rounded-full bg-black/50 backdrop-blur-sm transition-all hover:scale-110 hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white", "h-5 w-5")}

          {/* Content Overlay */}
          <div className="absolute bottom-0 left-0 right-0 p-6">
            <h3 className="mb-3 text-2xl font-bold text-white line-clamp-2 leading-tight">
              {renderTitle()}
            </h3>
            
            <div className="flex flex-wrap items-center gap-4 text-white/90">
              <div className="flex items-center gap-2">
                <Calendar aria-hidden="true" className="h-4 w-4" />
                <span className="text-sm font-medium">
                  {formatDate("d 'de' MMM")}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin aria-hidden="true" className="h-4 w-4" />
                <span className="text-sm font-medium">
                  {event.location.neighborhood || event.location.city}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Users aria-hidden="true" className="h-4 w-4" />
                <span className="text-sm font-medium">
                  {event.participants_count} participantes
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Hover Glow */}
        <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/10 to-purple-500/10" />
        </div>
      </motion.article>
    );
  }

  // ============================================================================
  // COMPACT VARIANT
  // ============================================================================
  
  if (variant === 'compact') {
    return (
      <motion.article
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        whileHover={{ scale: 1.02 }}
        transition={{ duration: MOTION_DURATION_S.normal }}
        onClick={handleCardClick}
        className={cn(
          "group flex cursor-pointer gap-4 overflow-hidden rounded-xl border border-border bg-card p-4 transition-all hover:border-primary/30 hover:shadow-lg",
          className
        )}
      >
        {/* Image */}
        <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-lg">
          <img
            src={event.cover_image_url}
            alt={event.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
          />
          {lifecycleLabel ? (
            <Badge className="absolute left-1 top-1 bg-zinc-800/90 text-white border-0 text-[10px] px-1.5 py-0.5">
              {lifecycleLabel}
            </Badge>
          ) : event.is_free && (
            <Badge className="absolute left-1 top-1 bg-green-500/90 text-white border-0 text-[10px] px-1.5 py-0.5">
              Gratis
            </Badge>
          )}
        </div>

        {/* Content */}
        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <div>
            <h3 className="mb-1 text-sm font-bold text-foreground line-clamp-2 leading-tight group-hover:text-primary transition-colors">
              {renderTitle()}
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <Calendar aria-hidden="true" className="h-3 w-3" />
                {formatDate("d MMM")}
              </span>
              <span>-</span>
              <span className="flex items-center gap-1">
                <MapPin aria-hidden="true" className="h-3 w-3" />
                {event.location.neighborhood || event.location.city}
              </span>
            </div>
          </div>
          
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {event.participants_count} participantes
            </span>
            <ArrowRight aria-hidden="true" className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
          </div>
        </div>
      </motion.article>
    );
  }

  // ============================================================================
  // DEFAULT VARIANT
  // ============================================================================
  
  return (
    <motion.article
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      whileHover={{ y: -4 }}
      transition={{ duration: MOTION_DURATION_S.slow }}
      onClick={handleCardClick}
      className={cn(
        "group relative cursor-pointer overflow-hidden rounded-2xl border border-border bg-card shadow-lg transition-all hover:border-primary/30 hover:shadow-xl",
        className
      )}
    >
      {/* Image */}
      <div className="relative aspect-[16/9] overflow-hidden">
        <img
          src={event.cover_image_url}
          alt={event.title}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        
        {/* Top Badges */}
        <div className="absolute left-4 top-4 flex flex-wrap gap-2">
          <Badge className="bg-primary/90 text-primary-foreground backdrop-blur-sm border-0 text-xs">
            {event.category}
          </Badge>
          {isOnline && (
            <Badge className="bg-blue-500/90 text-white backdrop-blur-sm border-0 text-xs gap-1">
              <Video aria-hidden="true" className="h-3 w-3" />
              Online
            </Badge>
          )}
          {event.is_free && (
            <Badge className="bg-green-500/90 text-white backdrop-blur-sm border-0 text-xs gap-1">
              <Sparkles aria-hidden="true" className="h-3 w-3" />
              Gratuito
            </Badge>
          )}
        </div>

        {favoriteButton("absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-black/50 backdrop-blur-sm transition-all hover:scale-110 hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white", "h-4 w-4")}

        {/* Status Badge */}
        {lifecycleLabel ? (
          <div className="absolute bottom-4 left-4">
            <Badge className="bg-zinc-800/90 text-white backdrop-blur-sm border-0 text-xs">
              {lifecycleLabel}
            </Badge>
          </div>
        ) : (isAlmostFull || isSoldOut) && (
          <div className="absolute bottom-4 left-4">
            <Badge className={cn(
              "backdrop-blur-sm border-0 text-xs",
              isSoldOut ? "bg-red-500/90 text-white" : "bg-amber-500/90 text-white animate-pulse"
            )}>
              {isSoldOut ? 'Esgotado' : 'Ultimas vagas'}
            </Badge>
          </div>
        )}

        {/* Verified Organizer */}
        {event.organizer.verified && (
          <div className="absolute bottom-4 right-4">
            <div className="flex items-center gap-1 rounded-full bg-blue-600/90 px-2 py-1 text-xs text-white backdrop-blur-sm">
              <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
              <span className="hidden sm:inline">Verificado</span>
            </div>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="p-5">
        {/* Title */}
        <h3 className="mb-3 text-lg font-bold text-foreground line-clamp-2 leading-tight group-hover:text-primary transition-colors">
          {renderTitle()}
        </h3>

        {/* Meta Info */}
        <div className="mb-4 space-y-2 text-sm">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Calendar aria-hidden="true" className="h-4 w-4 text-primary" />
            <span className="font-medium text-foreground">
              {formatDate("EEEE, d 'de' MMMM")}
            </span>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <MapPin aria-hidden="true" className="h-4 w-4" />
            <span className="truncate">
              {event.location.venue_name || event.location.neighborhood || event.location.city}
            </span>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Users aria-hidden="true" className="h-4 w-4" />
            <span>{event.participants_count} participantes</span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border pt-4">
          <div className="flex items-center gap-2">
            <img
              src={resolveAvatarSource(event.organizer.avatar_url) ?? '/placeholder.svg'}
              alt={event.organizer.name}
              className="h-8 w-8 rounded-full border border-border object-cover"
            />
            <span className="text-xs text-muted-foreground truncate max-w-[120px]">
              {event.organizer.name}
            </span>
          </div>
          
          <span aria-hidden="true" className="flex items-center gap-2 text-sm font-medium text-primary">
            Ver detalhes
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </span>
        </div>
      </div>

      {/* Hover Glow */}
      <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-purple-500/5" />
      </div>
    </motion.article>
  );
}
