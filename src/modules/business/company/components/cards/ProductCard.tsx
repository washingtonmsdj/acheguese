import { Percent, Sparkles, Utensils } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { resolveProductPrice } from '@/shared/utils/currency';
import { formatPrice } from '../../utils';
import type { ProductCardProps } from '../../sections/types';

function isValidPrice(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function ProductCard({ product }: ProductCardProps) {
  // Mesmo juiz do catálogo público: promo 0 conta, promo >= regular não
  // vira "Oferta" nem eleva o preço, inválido não derruba o card.
  const { regularPrice, promotionalPrice, displayPrice } = resolveProductPrice(
    product.price,
    product.promotional_price,
  );
  return (
    <div className="group flex h-full flex-col overflow-hidden rounded-[20px] border border-territory-on-image/10 bg-territory-on-image/[0.03] transition-colors hover:border-territory-action-on-image/24">
      <div className="relative aspect-[1.28/1] overflow-hidden bg-[linear-gradient(135deg,hsl(var(--territory-action-on-image)/0.12),hsl(var(--territory-image-overlay)/0.96))] xl:aspect-[1.54/1] [@media(max-height:1100px)]:aspect-[1.62/1] [@media(max-height:980px)]:aspect-[1.7/1] [@media(max-height:860px)]:aspect-[1.72/1]">
        {product.image_url ? (
          <img
            src={product.image_url}
            alt={product.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Utensils className="h-10 w-10 text-territory-action-on-image/32" />
          </div>
        )}
        {product.featured ? (
          <Badge className="absolute left-3 top-3 border-0 bg-territory-brand/90 text-territory-image-overlay shadow-territory-highlight">
            <Sparkles className="mr-1 h-3 w-3" /> Destaque
          </Badge>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col justify-between space-y-1.5 p-3 xl:space-y-1 xl:p-[0.5625rem] [@media(max-height:1100px)]:space-y-[0.1875rem] [@media(max-height:1100px)]:p-[0.4625rem] [@media(max-height:980px)]:space-y-0.5 [@media(max-height:980px)]:p-[0.4375rem] [@media(max-height:860px)]:space-y-0.5 [@media(max-height:860px)]:p-[0.4rem]">
        <div className="space-y-1 xl:space-y-[0.1875rem]">
          <h3 className="line-clamp-2 text-sm font-semibold text-territory-on-image sm:text-[15px] xl:text-[13.5px] [@media(max-height:1100px)]:text-[12.5px] [@media(max-height:860px)]:text-[12px]">
            {product.name}
          </h3>
        </div>

        <div className="space-y-0.5 [@media(max-height:980px)]:space-y-0">
          {promotionalPrice !== null && regularPrice !== null ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-territory-action-on-image sm:text-[15px]">
                {formatPrice(promotionalPrice)}
              </span>
              {regularPrice !== null ? (
                <span className="text-xs text-territory-on-image/36 line-through">{formatPrice(regularPrice)}</span>
              ) : null}
              <Badge className="border border-territory-success/20 bg-territory-success/10 text-[10px] text-territory-success">
                <Percent className="mr-1 h-2.5 w-2.5" /> Oferta
              </Badge>
            </div>
          ) : (
            <>
              {displayPrice !== null && displayPrice > 0 ? (
                <p className="text-[11px] font-medium text-territory-on-image/40 xl:text-[10px]">A partir de</p>
              ) : null}
              <span className="text-[1.08rem] font-bold leading-none text-territory-on-image sm:text-[1.12rem] xl:text-[1rem] [@media(max-height:980px)]:text-[0.95rem] [@media(max-height:860px)]:text-[0.9rem]">
                {displayPrice === null ? "Consultar preço" : formatPrice(displayPrice)}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
