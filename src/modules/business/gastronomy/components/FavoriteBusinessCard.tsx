/**
 * FavoriteBusinessCard — Card de restaurante favorito
 *
 * Componente específico para a página de favoritos.
 * Recebe FavoriteBusiness diretamente — sem conversão de tipos.
 * Constrói a URL pública transacional via GastronomyUrlService (SSOT).
 */

import { Link } from 'react-router-dom';
import { Loader2, Star, Trash2, Truck, UtensilsCrossed } from 'lucide-react';

import type { FavoriteBusiness } from '@/core/business/services/gastronomy.favorites.queries';
import { GastronomyUrlService } from '@/core/verticals/gastronomy/services/GastronomyUrlService';
import { Badge } from '@/shared/components/ui/badge';
import { BusinessLogo } from '@/shared/components/ui/business-logo';
import { getCuisineLabel } from '../constants';

interface FavoriteBusinessCardProps {
  favorite: FavoriteBusiness;
  /** Remoção honesta: o pai só tira o item da lista após sucesso do serviço. */
  onRemove?: () => void;
  isRemoving?: boolean;
  removeDisabled?: boolean;
}

export function FavoriteBusinessCard({
  favorite: fav,
  onRemove,
  isRemoving = false,
  removeDisabled = false,
}: FavoriteBusinessCardProps) {
  const url =
    fav.business_geographic_path && fav.business_slug
      ? GastronomyUrlService.getPublicDetailUrlFromTerritory(
          fav.business_geographic_path,
          fav.business_slug,
        )
      : null;

  const cuisineLabel = fav.cuisine_type ? getCuisineLabel(fav.cuisine_type) : null;

  const content = (
    <>
      <div className="relative aspect-[16/10] overflow-hidden bg-territory-raised">
        {fav.business_banner_url ? (
          <img
            src={fav.business_banner_url}
            alt={fav.business_name}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <UtensilsCrossed className="h-12 w-12 text-territory-muted" aria-hidden="true" />
          </div>
        )}

        <div className="absolute bottom-3 left-3 h-16 w-16 overflow-hidden rounded-xl border-2 border-territory-surface bg-territory-surface shadow-lg">
          <BusinessLogo
            name={fav.business_name}
            logoUrl={fav.business_logo_url}
            alt={fav.business_name}
            initialsClassName="text-xl"
          />
        </div>

        {fav.price_range ? (
          <div className="absolute right-3 top-3">
            <Badge className="border-0 bg-black/60 text-xs text-white backdrop-blur-sm">
              {fav.price_range}
            </Badge>
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <div>
          <h3 className="line-clamp-2 font-heading text-base font-bold leading-tight transition-colors group-hover:text-territory-brand">
            {fav.business_name}
          </h3>
          {cuisineLabel ? (
            <p className="text-sm leading-tight text-territory-muted">{cuisineLabel}</p>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-2">
          {fav.business_rating > 0 ? (
            <div className="flex items-center gap-1">
              <Star className="h-4 w-4 fill-territory-star text-territory-star" aria-hidden="true" />
              <span className="text-sm font-bold">{fav.business_rating.toFixed(1)}</span>
              <span className="text-xs text-territory-muted">
                ({fav.business_total_reviews})
              </span>
            </div>
          ) : null}
          {fav.delivery_enabled ? (
            <div className="flex items-center gap-1 text-xs font-medium text-territory-success">
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delivery</span>
            </div>
          ) : null}
        </div>

        <div className="mt-auto flex w-full items-center justify-center gap-1 rounded-xl border border-territory-border px-3 py-2 text-sm font-semibold text-territory-brand transition-colors group-hover:border-territory-brand group-hover:bg-territory-brand group-hover:text-territory-on-image">
          Ver cardápio
        </div>
      </div>
    </>
  );

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-territory-border bg-territory-surface text-territory-ink shadow-sm transition-all duration-300 hover:border-territory-brand/35 hover:shadow-md">
      {url ? (
        <Link
          to={url}
          className="flex flex-1 flex-col focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-brand"
          aria-label={`Ver ${fav.business_name}`}
        >
          {content}
        </Link>
      ) : (
        <div className="flex flex-1 flex-col">{content}</div>
      )}
      {onRemove ? (
        <div className="border-t border-territory-border px-4 py-2">
          <button
            type="button"
            aria-label={`Remover ${fav.business_name} dos favoritos`}
            disabled={removeDisabled}
            onClick={onRemove}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-territory-muted transition-colors hover:bg-territory-raised hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-brand disabled:opacity-50"
          >
            {isRemoving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            )}
            {isRemoving ? 'Removendo...' : 'Remover dos favoritos'}
          </button>
        </div>
      ) : null}
    </article>
  );
}
