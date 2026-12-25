/**
 * Card publico de negocio gastronomico.
 *
 * Exibe status operacional, metadados de decisao, favoritos e CTA para a
 * pagina transacional do estabelecimento.
 */

import { memo, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { MOTION_DURATION_S } from '@/shared/constants/motion';
import {
  Star,
  MapPin,
  Clock,
  Truck,
  Store,
  BadgeCheck,
  Heart,
  Sparkles,
  TrendingUp,
  Package,
  Flame,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { cn } from '@/shared/utils/cn';
import { GastronomyUrlService } from '@/core/verticals/gastronomy/services/GastronomyUrlService';
import { getOpeningStatus } from '@/core/business/utils/openingHoursHelpers';
import type { BusinessHours } from '@/core/business/types/Business';
import { getCuisineLabel } from '../constants';
import { resolveGastronomyProximity } from '../utils/proximity';
import type { GastronomyBusiness } from '../types';

// ============================================================================
// TYPES
// ============================================================================

export interface GastronomyCardProps {
  business: GastronomyBusiness;
  variant?: 'grid' | 'list' | 'compact';
  featured?: boolean;
  distanceMeters?: number;
  isFavorite?: boolean;
  onToggleFavorite?: (id: string) => void;
  showPromotion?: boolean;
  className?: string;
}

// ============================================================================
// DESIGN CONSTANTS
// ============================================================================

const CARD_ANIMATION = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -20 },
  transition: { duration: MOTION_DURATION_S.slow },
};

const HOVER_SCALE = 1.02;
const TAP_SCALE = 0.98;

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Gera texto de status operacional inteligente
 */
function getSmartOpeningStatus(
  horarioFuncionamento: BusinessHours | undefined,
): {
  isOpen: boolean | null;
  statusText: string;
  statusColor: string;
  icon: React.ReactNode;
} {
  // Mesmo SSOT do filtro aberto-agora e do detalhe; horario nao
  // informado nao vira "Fechado" fingido.
  const status = getOpeningStatus(horarioFuncionamento);

  if (status.isOpen === null) {
    // Desconhecido: neutro, nunca "Fechado" destrutivo.
    return {
      isOpen: null,
      statusText: status.message,
      statusColor: 'bg-muted text-muted-foreground',
      icon: <Clock className="h-3 w-3" />,
    };
  }
  if (status.isOpen) {
    return {
      isOpen: true,
      statusText: status.nextChange ?? 'Aberto agora',
      statusColor: 'bg-success text-success-foreground',
      icon: <Clock className="h-3 w-3" />,
    };
  }

  return {
    isOpen: false,
    statusText: status.nextChange ?? status.message,
    statusColor: 'bg-destructive text-destructive-foreground',
    icon: <Clock className="h-3 w-3" />,
  };
}

/**
 * Formata tempo de entrega
 */
function formatDeliveryTime(min?: number, max?: number): string {
  if (typeof min !== 'number' || !Number.isFinite(min) || min <= 0) return '';
  if (typeof max !== 'number' || !Number.isFinite(max) || max <= min) {
    return `${min} min`;
  }
  return `${min}-${max} min`;
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export const GastronomyCard = memo<GastronomyCardProps>(
  ({
    business,
    variant = 'grid',
    featured = false,
    distanceMeters,
    isFavorite = false,
    onToggleFavorite,
    showPromotion = false,
    className,
  }) => {
    const navigate = useNavigate();
    const { gastronomy_profile: gp } = business;

    // ========================================================================
    // COMPUTED VALUES
    // ========================================================================

    const url = useMemo(
      () =>
        business.slug && business.geographic_path
          ? GastronomyUrlService.getPublicDetailUrlFromTerritory(
              business.geographic_path,
              business.slug,
            )
          : null,
      [business.slug, business.geographic_path],
    );

    const openingStatus = useMemo(
      () => getSmartOpeningStatus(business.horario_funcionamento),
      [business.horario_funcionamento],
    );

    const proximity = useMemo(
      () => resolveGastronomyProximity(distanceMeters),
      [distanceMeters],
    );

    const cuisineLabel = useMemo(
      () => getCuisineLabel(gp.cuisine_type),
      [gp.cuisine_type],
    );

    // Tempo de entrega so e sinal real de quem faz delivery: perfil
    // somente-retirada com tempo residual nao promete entrega na vitrine
    // (mesma regra do FoodItemCard).
    const deliveryTime = useMemo(
      () =>
        gp.delivery_enabled
          ? formatDeliveryTime(gp.delivery_time_min, gp.delivery_time_max)
          : '',
      [gp.delivery_enabled, gp.delivery_time_min, gp.delivery_time_max],
    );

    const isFreeDelivery = gp.delivery_enabled && gp.delivery_fee === 0;
    const neighborhoodName = business.location?.name || '';

    // ========================================================================
    // HANDLERS
    // ========================================================================

    const handleCardClick = useCallback(() => {
      if (url) navigate(url);
    }, [url, navigate]);

    // Onda 9: o card inteiro navega no clique — Enter/Espaço no próprio card
    // fazem o mesmo (padrão do MenuItemCard e da imagem do detalhe premium).
    // Eventos vindos de elementos interativos internos (ex.: favoritar, que
    // já tem o próprio clique) não disparam a navegação.
    const handleCardKeyDown = useCallback(
      (event: React.KeyboardEvent) => {
        if (!url) return;
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          handleCardClick();
        }
      },
      [url, handleCardClick],
    );

    const handleFavoriteClick = useCallback(
      (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        onToggleFavorite?.(business.id);
      },
      [business.id, onToggleFavorite],
    );

    // ========================================================================
    // RENDER VARIANTS
    // ========================================================================

    if (variant === 'list') {
      return (
        <motion.article
          {...CARD_ANIMATION}
          whileHover={{ scale: HOVER_SCALE }}
          whileTap={{ scale: TAP_SCALE }}
          className={cn(
            'group relative flex gap-4 overflow-hidden rounded-xl border border-border/50 bg-card p-3 transition-all duration-200 hover:border-primary/30 hover:shadow-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
            className,
          )}
          onClick={handleCardClick}
          onKeyDown={handleCardKeyDown}
          role={url ? 'button' : 'article'}
          tabIndex={url ? 0 : undefined}
          aria-label={`${business.name} - ${cuisineLabel}`}
        >
          {/* Imagem/Logo */}
          <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-lg sm:h-28 sm:w-28">
            {business.banner_url ? (
              <img
                src={business.banner_url}
                alt={business.name}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-orange-500/10 to-red-500/10">
                <Store className="h-8 w-8 text-orange-500/50" />
              </div>
            )}

            {/* Status Badge */}
            <div
              className={cn(
                'absolute left-1.5 top-1.5 flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-sm',
                openingStatus.statusColor,
              )}
            >
              {openingStatus.icon}
              <span>{openingStatus.statusText}</span>
            </div>
          </div>

          {/* Conteúdo */}
          <div className="flex min-w-0 flex-1 flex-col justify-between py-1">
            {/* Header */}
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="line-clamp-1 text-base font-bold text-foreground transition-colors group-hover:text-primary">
                  {business.name}
                  {business.is_verified && (
                    <BadgeCheck className="ml-1 inline h-4 w-4 text-primary" />
                  )}
                </h3>
                {onToggleFavorite && (
                  <button
                    onClick={handleFavoriteClick}
                    className="shrink-0 transition-transform hover:scale-110"
                    aria-label={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                  >
                    <Heart
                      className={cn(
                        'h-5 w-5 transition-colors',
                        isFavorite ? 'fill-red-500 text-red-500' : 'text-muted-foreground',
                      )}
                    />
                  </button>
                )}
              </div>

              <p className="text-xs text-muted-foreground">{cuisineLabel}</p>

              {/* Metadados */}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {/* Rating */}
                {business.rating > 0 && (
                  <span className="flex items-center gap-1 font-medium text-foreground">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                    {business.rating.toFixed(1)}
                    <span className="text-muted-foreground">({business.total_reviews})</span>
                  </span>
                )}

                {/* Preço */}
                <Badge variant="outline" className="h-5 px-1.5 py-0 text-[10px] font-semibold">
                  {gp.price_range}
                </Badge>

                {/* Localização/Distância */}
                {proximity ? (
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    {proximity.distanceLabel}
                  </span>
                ) : neighborhoodName ? (
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    {neighborhoodName}
                  </span>
                ) : null}

                {/* Tempo de entrega */}
                {deliveryTime && (
                  <span className="flex items-center gap-1">
                    <Truck className="h-3 w-3" />
                    {deliveryTime}
                  </span>
                )}
              </div>
            </div>

            {/* Footer - Badges */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {isFreeDelivery && (
                <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 text-[10px]">
                  <Truck className="mr-1 h-3 w-3" />
                  Entrega grátis
                </Badge>
              )}
              {featured && (
                <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20 text-[10px]">
                  <Sparkles className="mr-1 h-3 w-3" />
                  Destaque
                </Badge>
              )}
              {business.is_premium && (
                <Badge className="bg-primary/10 text-primary border-primary/20 text-[10px]">
                  <TrendingUp className="mr-1 h-3 w-3" />
                  Premium
                </Badge>
              )}
              {showPromotion && (
                <Badge className="bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20 text-[10px]">
                  <Flame className="mr-1 h-3 w-3" aria-hidden="true" />
                  Promoção
                </Badge>
              )}
            </div>
          </div>
        </motion.article>
      );
    }

    if (variant === 'compact') {
      return (
        <motion.article
          {...CARD_ANIMATION}
          whileHover={{ scale: HOVER_SCALE }}
          whileTap={{ scale: TAP_SCALE }}
          className={cn(
            'group relative flex flex-col overflow-hidden rounded-lg border border-border/50 bg-card transition-all duration-200 hover:border-primary/30 hover:shadow-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
            className,
          )}
          onClick={handleCardClick}
          onKeyDown={handleCardKeyDown}
          role={url ? 'button' : 'article'}
          tabIndex={url ? 0 : undefined}
          aria-label={`${business.name} - ${cuisineLabel}`}
        >
          {/* Imagem */}
          <div className="relative aspect-[4/3] overflow-hidden">
            {business.banner_url ? (
              <img
                src={business.banner_url}
                alt={business.name}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-orange-500/10 to-red-500/10">
                <Store className="h-12 w-12 text-orange-500/50" />
              </div>
            )}

            {/* Status Badge */}
            <div
              className={cn(
                'absolute left-2 top-2 flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-sm',
                openingStatus.statusColor,
              )}
            >
              {openingStatus.icon}
              <span className="hidden sm:inline">{openingStatus.statusText}</span>
            </div>

            {/* Favorite Button */}
            {onToggleFavorite && (
              <button
                onClick={handleFavoriteClick}
                className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/50 backdrop-blur-sm transition-transform hover:scale-110"
                aria-label={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
              >
                <Heart
                  className={cn(
                    'h-4 w-4 transition-colors',
                    isFavorite ? 'fill-red-500 text-red-500' : 'text-white',
                  )}
                />
              </button>
            )}

            {/* Badges Overlay */}
            {(isFreeDelivery || featured) && (
              <div className="absolute bottom-2 left-2 flex gap-1">
                {isFreeDelivery && (
                  <Badge className="bg-success text-success-foreground border-0 text-[10px]">
                    Entrega grátis
                  </Badge>
                )}
                {featured && (
                  <Badge className="bg-warning text-warning-foreground border-0 text-[10px]">
                    Destaque
                  </Badge>
                )}
              </div>
            )}
          </div>

          {/* Conteúdo */}
          <div className="flex flex-col gap-2 p-3">
            <div>
              <h3 className="line-clamp-1 text-sm font-bold text-foreground transition-colors group-hover:text-primary">
                {business.name}
              </h3>
              <p className="text-xs text-muted-foreground">{cuisineLabel}</p>
            </div>

            {/* Metadados */}
            <div className="flex items-center justify-between text-xs">
              {business.rating > 0 && (
                <span className="flex items-center gap-1 font-medium">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                  {business.rating.toFixed(1)}
                </span>
              )}
              <Badge variant="outline" className="h-4 px-1.5 py-0 text-[10px]">
                {gp.price_range}
              </Badge>
            </div>
          </div>
        </motion.article>
      );
    }

    // ========================================================================
    // GRID VARIANT (DEFAULT)
    // ========================================================================

    return (
      <motion.article
        {...CARD_ANIMATION}
        whileHover={{ scale: HOVER_SCALE }}
        whileTap={{ scale: TAP_SCALE }}
        className={cn(
          'group relative flex flex-row overflow-hidden rounded-xl border border-border/50 bg-card transition-all duration-300 hover:border-primary/30 hover:shadow-md cursor-pointer h-[88px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
          featured && 'ring-2 ring-primary/20',
          className,
        )}
        onClick={handleCardClick}
        onKeyDown={handleCardKeyDown}
        role={url ? 'button' : 'article'}
        tabIndex={url ? 0 : undefined}
        aria-label={`${business.name} - ${cuisineLabel}`}
      >
        {/* Imagem quadrada à esquerda */}
        <div className="relative h-full w-[88px] shrink-0 overflow-hidden">
          {business.banner_url ? (
            <img
              src={business.banner_url}
              alt={business.name}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-orange-500/10 to-red-500/10">
              <Store className="h-8 w-8 text-orange-500/40" />
            </div>
          )}

          {/* Premium/Featured badge */}
          {(business.is_premium || featured) && (
            <div className="absolute top-1 left-1">
              <div className="h-1.5 w-1.5 rounded-full bg-primary" />
            </div>
          )}
        </div>

        {/* Conteúdo à direita */}
        <div className="flex min-w-0 flex-1 flex-col justify-between px-2.5 py-2">
          {/* Nome + verificado */}
          <div className="flex items-start justify-between gap-1">
            <h3 className="line-clamp-1 text-sm font-bold leading-tight text-foreground transition-colors group-hover:text-primary">
              {business.name}
            </h3>
            {business.is_verified && (
              <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-primary mt-0.5" />
            )}
          </div>

          {/* Culinária */}
          <p className="text-[11px] text-muted-foreground truncate">{cuisineLabel}</p>

          {/* Rating + preço */}
          <div className="flex items-center gap-2">
            {business.rating > 0 && (
              <span className="flex items-center gap-0.5 text-[11px] font-semibold">
                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                {business.rating.toFixed(1)}
              </span>
            )}
            <Badge variant="outline" className="h-4 px-1.5 py-0 text-[10px] font-medium">
              {gp.price_range}
            </Badge>
            {isFreeDelivery && (
              <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-medium">Grátis</span>
            )}
          </div>

          {/* Distância ou bairro + tempo + status */}
          <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
            <span className={cn(
              'flex items-center gap-0.5 font-medium shrink-0',
              openingStatus.isOpen === null ? 'text-muted-foreground' : openingStatus.isOpen ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400',
            )}>
              {openingStatus.statusText}
            </span>
            {proximity ? (
              <span className="flex items-center gap-0.5">
                <MapPin className="h-2.5 w-2.5 shrink-0" />
                {proximity.distanceLabel}
              </span>
            ) : neighborhoodName ? (
              <span className="flex items-center gap-0.5 truncate">
                <MapPin className="h-2.5 w-2.5 shrink-0" />
                <span className="truncate">{neighborhoodName}</span>
              </span>
            ) : null}
            {deliveryTime && (
              <span className="flex items-center gap-0.5 shrink-0">
                <Clock className="h-2.5 w-2.5" />
                {deliveryTime}
              </span>
            )}
          </div>
        </div>

        {/* Hover Glow */}
        <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100">
          <div className="absolute inset-0 bg-gradient-to-r from-primary/5 to-transparent" />
        </div>
      </motion.article>
    );
  },
);

GastronomyCard.displayName = 'GastronomyCard';
