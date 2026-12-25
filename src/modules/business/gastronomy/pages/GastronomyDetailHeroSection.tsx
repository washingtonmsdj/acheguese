import {
  ArrowLeft,
  BadgeCheck,
  Clock,
  Heart,
  MapPin,
  Share2,
  Star,
  Truck,
  UtensilsCrossed,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Separator } from '@/shared/components/ui/separator';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { cn } from '@/shared/utils/cn';

interface HeroSectionProps {
  business: {
    name: string;
    description?: string;
    banner_url?: string;
    is_verified?: boolean;
    rating: number;
    total_reviews: number;
    fotos?: string[];
  };
  profile: {
    delivery_enabled: boolean;
    delivery_time_min?: number | null;
    delivery_time_max?: number | null;
  };
  openingStatus: {
    isOpen: boolean | null;
    statusText: string;
    dotColor: 'green' | 'red' | 'yellow' | 'gray';
    closingTime?: string | null;
  } | null;
  neighborhoodName: string;
  cuisineLabel: string;
  isFavorited: boolean;
  isFavoriteStateError?: boolean;
  isFavoriteStateLoading?: boolean;
  onRetryFavoriteState?: () => void;
  onToggleFavorite: () => void;
  onShare: () => void;
  onBack: () => void;
  isLoading: boolean;
}

export function GastronomyDetailHeroSection({
  business,
  profile,
  openingStatus,
  neighborhoodName,
  cuisineLabel,
  isFavorited,
  isFavoriteStateError = false,
  isFavoriteStateLoading = false,
  onRetryFavoriteState,
  onToggleFavorite,
  onShare,
  onBack,
  isLoading,
}: HeroSectionProps) {
  // Sinais só com prova: sem avaliação não existe nota "0.0" (regra do
  // GastronomyCard) e tempo de entrega ausente não vira faixa inventada
  // (as colunas são anuláveis; null limpa o valor).
  const ratingLabel =
    Number.isFinite(business.rating) && business.rating > 0
      ? business.rating.toFixed(1)
      : null;
  const reviewsLabel =
    Number.isFinite(business.total_reviews) && business.total_reviews > 0
      ? `(${business.total_reviews})`
      : null;
  const deliveryMin =
    typeof profile.delivery_time_min === 'number' &&
    Number.isFinite(profile.delivery_time_min) &&
    profile.delivery_time_min > 0
      ? profile.delivery_time_min
      : null;
  const deliveryMax =
    typeof profile.delivery_time_max === 'number' &&
    Number.isFinite(profile.delivery_time_max) &&
    profile.delivery_time_max > 0
      ? profile.delivery_time_max
      : null;
  const deliveryTimeLabel =
    deliveryMin !== null && deliveryMax !== null
      ? deliveryMax >= deliveryMin
        ? deliveryMax === deliveryMin
          ? `${deliveryMin} min`
          : `${deliveryMin}-${deliveryMax} min`
        : null
      : deliveryMin !== null
        ? `${deliveryMin} min`
        : deliveryMax !== null
          ? `até ${deliveryMax} min`
          : null;

  return (
    <div className="relative h-[32vh] min-h-[240px] max-h-[360px] w-full overflow-hidden bg-territory-raised">
      {isLoading ? (
        <Skeleton className="h-full w-full bg-territory-raised" />
      ) : business.banner_url ? (
        <img
          src={business.banner_url}
          alt={business.name}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-territory-raised to-territory-surface" />
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/20" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/40 to-transparent" />

      <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between p-4 sm:p-6">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-11 w-11 rounded-full bg-black/40 text-white backdrop-blur-sm hover:bg-black/60"
          onClick={onBack}
          aria-label="Voltar"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Button>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className={cn(
              'h-11 w-11 rounded-full backdrop-blur-sm transition-all',
              isFavorited
                ? 'bg-territory-error/85 text-territory-on-status hover:bg-territory-error'
                : 'bg-black/40 text-white hover:bg-black/60'
            )}
            onClick={onToggleFavorite}
            disabled={isFavoriteStateError || isFavoriteStateLoading}
            aria-label={
              isFavoriteStateError
                ? 'Não foi possível verificar favorito'
                : isFavoriteStateLoading
                  ? 'Verificando favorito'
                  : isFavorited
                    ? 'Remover dos favoritos'
                    : 'Adicionar aos favoritos'
            }
          >
            <Heart className={cn('h-5 w-5', isFavorited && 'fill-current')} aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-11 w-11 rounded-full bg-black/40 text-white backdrop-blur-sm hover:bg-black/60"
            onClick={onShare}
            aria-label="Compartilhar estabelecimento"
          >
            <Share2 className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {isFavoriteStateError ? (
        <div className="absolute right-4 top-[4.5rem] z-20 flex items-center gap-2 rounded-full bg-black/60 py-1.5 pl-3 pr-1.5 text-xs text-white backdrop-blur-sm sm:right-6">
          <span>Não foi possível verificar seu favorito</span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 rounded-full bg-white/15 px-2.5 text-xs text-white hover:bg-white/25"
            onClick={onRetryFavoriteState}
          >
            Tentar novamente
          </Button>
        </div>
      ) : null}

      <div className="absolute inset-x-0 bottom-0 z-10 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {business.is_verified ? (
              <Badge className="border-0 bg-territory-brand/90 text-territory-on-image backdrop-blur-sm">
                <BadgeCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                Verificado
              </Badge>
            ) : null}
            {profile.delivery_enabled ? (
              <Badge className="border-0 bg-territory-success/90 text-territory-on-image backdrop-blur-sm">
                <Truck className="mr-1 h-3 w-3" aria-hidden="true" />
                Delivery
              </Badge>
            ) : null}
            {openingStatus ? (
              <Badge
                className={cn(
                  'gap-1.5 border-0 text-territory-on-image backdrop-blur-sm',
                  openingStatus.isOpen === null
                    ? 'bg-territory-raised/90'
                    : openingStatus.isOpen
                      ? 'bg-territory-success/90'
                      : 'bg-territory-warning/90'
                )}
              >
                <span className={cn("h-2 w-2 rounded-full bg-current opacity-80", openingStatus.isOpen !== null && "animate-pulse")} />
                {openingStatus.statusText}
                {openingStatus.isOpen && openingStatus.closingTime ? (
                  <span className="hidden opacity-80 sm:inline">
                    Fecha às {openingStatus.closingTime}
                  </span>
                ) : null}
              </Badge>
            ) : null}
          </div>

          <h1 className="font-heading text-xl font-bold text-white sm:text-2xl lg:text-3xl">
            {business.name}
          </h1>

          {business.description ? (
            <p className="mt-1 line-clamp-1 max-w-2xl text-xs text-white/80 sm:text-sm">
              {business.description}
            </p>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/90 sm:text-sm">
            {ratingLabel ? (
              <>
                <div className="flex items-center gap-1.5">
                  <Star className="h-4 w-4 fill-territory-star text-territory-star" aria-hidden="true" />
                  <span className="font-semibold">{ratingLabel}</span>
                  {reviewsLabel ? <span className="text-white/60">{reviewsLabel}</span> : null}
                </div>
                <Separator orientation="vertical" className="hidden h-4 bg-white/30 sm:block" />
              </>
            ) : null}
            <div className="flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-white/70" aria-hidden="true" />
              <span>{neighborhoodName}</span>
            </div>
            <Separator orientation="vertical" className="hidden h-4 bg-white/30 sm:block" />
            <div className="flex items-center gap-1.5">
              <UtensilsCrossed className="h-4 w-4 text-white/70" aria-hidden="true" />
              <span>{cuisineLabel}</span>
            </div>
            {profile.delivery_enabled && deliveryTimeLabel ? (
              <>
                <Separator orientation="vertical" className="hidden h-4 bg-white/30 sm:block" />
                <div className="flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-white/70" aria-hidden="true" />
                  <span>{deliveryTimeLabel}</span>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
