/**
 * FoodItemCard - Card focado no prato/alimento (food-first)
 */

import { Link } from 'react-router-dom';
import { Badge } from '@/shared/components/ui/badge';
import { GastronomyUrlService } from '@/core/verticals/gastronomy/services/GastronomyUrlService';
import {
  Star,
  MapPin,
  Truck,
  Clock,
  Leaf,
  Flame,
  ChevronRight,
  UtensilsCrossed,
  BadgeCheck,
} from 'lucide-react';
import type { PublicGastronomyFoodItem } from '../types';
import { formatBrl } from '../utils/currency';
import { formatDistance } from '@/shared/utils/geolocation';

interface Props {
  item: PublicGastronomyFoodItem;
  variant?: 'card' | 'compact';
  distanceMeters?: number;
}

export function FoodItemCard({ item, variant = 'card', distanceMeters }: Props) {
  const url = GastronomyUrlService.getPublicDetailUrlFromTerritory(
    item.business_geographic_path,
    item.business_slug,
  );
  const distanceLabel =
    typeof distanceMeters === 'number' ? formatDistance(distanceMeters) : null;
  // Defesa na exibicao: selo/riscado so com desconto real (original
  // finito e maior que o preco, percentual arredondado >= 1). O mapper
  // publico ja reprova metadata invalida; item montado por outra via
  // nao pode exibir percentual negativo/absurdo.
  const promotionPercent =
    item.is_promotion &&
    Number.isFinite(item.price) &&
    item.price >= 0 &&
    typeof item.original_price === 'number' &&
    Number.isFinite(item.original_price) &&
    item.original_price > item.price
      ? Math.round((1 - item.price / item.original_price) * 100)
      : null;
  const hasPromotion = promotionPercent !== null && promotionPercent >= 1;
  // Nota 0 e ausencia de avaliacoes (media de notas 1-5 nunca e 0):
  // exibir estrela "0.0" punia loja nova como se fosse mal avaliada.
  // Valor invalido/fora da faixa nao vira "sem avaliacoes" nem nota
  // inventada: omite o selo (erro != vazio).
  const businessRating =
    Number.isFinite(item.business_rating) &&
    item.business_rating > 0 &&
    item.business_rating <= 5
      ? item.business_rating
      : null;
  const hasNoReviews = item.business_rating === 0;
  const deliveryTimeLabel =
    typeof item.business_delivery_time_min === 'number' &&
    Number.isFinite(item.business_delivery_time_min) &&
    item.business_delivery_time_min > 0
      ? typeof item.business_delivery_time_max === 'number' &&
        Number.isFinite(item.business_delivery_time_max) &&
        item.business_delivery_time_max > item.business_delivery_time_min
        ? item.business_delivery_time_min + '-' + item.business_delivery_time_max + ' min'
        : item.business_delivery_time_min + ' min'
      : null;
  const deliveryFee =
    typeof item.business_delivery_fee === 'number' &&
    Number.isFinite(item.business_delivery_fee) &&
    item.business_delivery_fee >= 0
      ? item.business_delivery_fee
      : null;

  if (variant === 'compact') {
    return (
      <Link to={url} className="block group" aria-label={`Ver cardápio de ${item.business_name}`}>
        <div className="flex gap-3 rounded-xl border border-border/50 bg-card p-2.5 transition-all duration-200 hover:border-primary/30 hover:shadow-md">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg">
            {item.image_url ? (
              <img src={item.image_url} alt={item.name} loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-secondary/50">
                <UtensilsCrossed className="h-6 w-6 text-muted-foreground" />
              </div>
            )}
            {hasPromotion && (
              <div className="absolute left-1 top-1 rounded-full bg-destructive px-1.5 py-0.5 text-[9px] font-bold text-destructive-foreground">
                -{promotionPercent}%
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col justify-between">
            <div>
              <h4 className="truncate text-sm font-semibold text-foreground transition-colors group-hover:text-primary">{item.name}</h4>
              <p className="truncate text-xs text-muted-foreground">
                {item.business_name}
                {distanceLabel ? ` - ${distanceLabel}` : ` - ${item.business_neighborhood}`}
              </p>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {hasPromotion && item.original_price && (
                  <span className="text-xs text-muted-foreground line-through">{formatBrl(item.original_price)}</span>
                )}
                <span className="text-sm font-bold text-primary">{formatBrl(item.price)}</span>
              </div>

              {businessRating !== null ? (
                <div className="flex items-center gap-1">
                  <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" aria-hidden="true" />
                  <span className="text-xs font-medium">{businessRating.toFixed(1)}</span>
                </div>
              ) : hasNoReviews ? (
                <span className="text-xs text-muted-foreground">Sem avaliações</span>
              ) : null}
            </div>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <Link to={url} className="block h-full group" aria-label={`Ver cardápio de ${item.business_name}`}>
      <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border/50 bg-card transition-all duration-300 hover:border-primary/30 hover:shadow-xl">
        <div className="relative aspect-[4/3] overflow-hidden">
          {item.image_url ? (
            <img
              src={item.image_url}
              alt={item.name}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-secondary/50">
              <UtensilsCrossed className="h-12 w-12 text-muted-foreground" />
            </div>
          )}

          <div className="absolute left-2.5 top-2.5 flex gap-1.5">
            <div
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-sm ${
                item.business_is_open === null
                  ? 'bg-gray-500/90 text-white'
                  : item.business_is_open
                    ? 'bg-green-500/90 text-white'
                    : 'bg-red-500/90 text-white'
              }`}
            >
              {item.business_is_open === null ? 'Horário não informado' : item.business_is_open ? 'Aberto' : 'Fechado'}
            </div>
            {hasPromotion && (
              <div className="rounded-full bg-destructive/90 px-2 py-0.5 text-[10px] font-semibold text-destructive-foreground backdrop-blur-sm">
                -{promotionPercent}% OFF
              </div>
            )}
            {item.provenance_verdict === 'verificado' && (
              <div
                className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white"
                aria-label="Preço confirmado com fonte verificada"
              >
                <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                Preço confirmado
              </div>
            )}
          </div>

          <div className="absolute right-2.5 top-2.5 flex flex-col gap-1">
            {item.is_vegan && (
              <Badge className="gap-0.5 border-0 bg-green-600/90 px-1.5 text-[9px] text-white">
                <Leaf className="h-2.5 w-2.5" /> Vegano
              </Badge>
            )}
            {item.is_vegetarian && !item.is_vegan && (
              <Badge className="gap-0.5 border-0 bg-green-500/90 px-1.5 text-[9px] text-white">
                <Leaf className="h-2.5 w-2.5" /> Vegetariano
              </Badge>
            )}
            {item.is_spicy && (
              <Badge className="gap-0.5 border-0 bg-orange-500/90 px-1.5 text-[9px] text-white">
                <Flame className="h-2.5 w-2.5" /> Picante
              </Badge>
            )}
          </div>

          {item.business_delivery_enabled && (deliveryTimeLabel || deliveryFee !== null) && (
            <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent px-3 pb-2 pt-5">
              <div className="flex items-center gap-3 text-[10px] text-white">
                {typeof item.business_delivery_time_min === 'number' &&
                  Number.isFinite(item.business_delivery_time_min) &&
                  item.business_delivery_time_min > 0 && (
                    <span className="flex items-center gap-0.5">
                      <Clock className="h-3 w-3" />
                      {typeof item.business_delivery_time_max === 'number' &&
                      Number.isFinite(item.business_delivery_time_max) &&
                      item.business_delivery_time_max > item.business_delivery_time_min
                        ? `${item.business_delivery_time_min}-${item.business_delivery_time_max} min`
                        : `${item.business_delivery_time_min} min`}
                    </span>
                  )}
                {typeof item.business_delivery_fee === 'number' &&
                  Number.isFinite(item.business_delivery_fee) &&
                  item.business_delivery_fee >= 0 && (
                  <span className="flex items-center gap-0.5">
                    <Truck className="h-3 w-3" />
                    {deliveryFee === 0 ? 'Grátis' : formatBrl(deliveryFee)}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col gap-2 p-2.5 sm:gap-2.5 sm:p-3.5">
          <div className="flex min-h-[2.75rem] items-start justify-between gap-2 sm:min-h-[3rem]">
            <h3 className="line-clamp-2 min-h-[2.75rem] text-sm font-bold leading-tight text-foreground transition-colors group-hover:text-primary sm:min-h-[3rem] sm:text-base">
              {item.name}
            </h3>
            <div className="shrink-0 text-right">
              {hasPromotion && item.original_price && (
                <span className="block text-[10px] text-muted-foreground line-through sm:text-xs">
                  {formatBrl(item.original_price)}
                </span>
              )}
              <span className="text-sm font-bold text-primary sm:text-base">{formatBrl(item.price)}</span>
            </div>
          </div>

          <p className="line-clamp-2 min-h-[2rem] text-[11px] text-muted-foreground sm:min-h-[2.25rem] sm:text-xs">{item.description}</p>

          <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground sm:text-xs">
            <span className="min-w-0 truncate font-medium text-foreground/80">{item.business_name}</span>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {businessRating !== null ? (
                <span className="flex items-center gap-0.5">
                  <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" aria-hidden="true" />
                  {businessRating.toFixed(1)}
                </span>
              ) : hasNoReviews ? (
                <span>Sem avaliações</span>
              ) : null}
              <span className="flex max-w-[84px] items-center gap-0.5 truncate sm:max-w-[120px]">
                <MapPin className="h-3 w-3" />
                {distanceLabel ?? item.business_neighborhood}
              </span>
            </div>
          </div>

          <div className="mt-auto flex w-full items-center justify-center gap-1 rounded-lg border border-border px-3 py-2 text-[11px] transition-colors group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground sm:text-xs">
            Ver cardápio <ChevronRight className="h-3 w-3" />
          </div>
        </div>
      </div>
    </Link>
  );
}

