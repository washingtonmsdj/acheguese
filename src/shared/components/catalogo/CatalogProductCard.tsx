import React from "react";

import { Package, Star, Sparkles } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { catalogPriceLabel } from "@/shared/components/catalogo/catalogPrice";
import { useImageLoadFailure } from "@/shared/hooks/useImageLoadFailure";
interface Product {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  image_url: string | null;
  category: string | null;
  featured: boolean;
  promotion: boolean;
  promotional_price?: number | null;
}

function isValidPrice(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}


export default function CatalogProductCard({
  product: p,
}: {
  product: Product;
}) {
  // Selo "Promoção" é promessa de desconto ao visitante: exige a campanha
  // declarada (flag) E desconto em vigor — promocional válido (0 conta,
  // fail-closed p/ ausente/NaN/negativo) abaixo do regular; sem regular
  // válido, o promocional válido é o preço do visitante (287A/334A).
  // Flag sozinha ou promocional >= regular não anuncia desconto falso.
  const hasActiveDiscount =
    isValidPrice(p.promotional_price) &&
    (!isValidPrice(p.price) || p.promotional_price < p.price);
  const image = useImageLoadFailure(p.image_url);
  return (
    <div
      className={`rounded-2xl border bg-card overflow-hidden ${p.featured ? "ring-2 ring-primary/30" : ""}`}
    >
      <div className="flex gap-3 p-3">
        <div className="h-16 w-16 rounded-xl bg-secondary overflow-hidden shrink-0 border relative">
          {p.image_url && !image.failed ? (
            <img
              src={p.image_url}
              alt={p.name}
              className="h-full w-full object-cover"
              loading="lazy"
              onError={image.onError}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <Package
                size={24}
                aria-hidden="true"
                className="text-muted-foreground"
              />
            </div>
          )}
          {p.featured && (
            <div className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-primary flex items-center justify-center">
              <Star
                aria-hidden="true"
                className="h-3 w-3 text-primary-foreground fill-primary-foreground"
              />
              <span className="sr-only">Destaque</span>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {/* Sem truncate/line-clamp: nome (120) e descrição (500)
                  cabem inteiros — o visitante não tem detalhe/expandir
                  para recuperar texto cortado em silêncio. */}
              <div className="flex items-start gap-1.5">
                <h2 className="min-w-0 text-sm font-semibold break-words">
                  {p.name}
                </h2>
                {p.promotion && hasActiveDiscount && (
                  <Badge className="shrink-0 bg-destructive/10 text-destructive border-destructive/20 text-[10px] px-1.5 py-0">
                    <Sparkles className="h-2.5 w-2.5 mr-0.5" />
                    Promoção
                  </Badge>
                )}
              </div>
              {p.category?.trim() && (
                <p className="text-[11px] text-muted-foreground break-words">
                  {p.category.trim()}
                </p>
              )}
            </div>
            <p className="text-sm font-bold text-primary whitespace-nowrap">
              {catalogPriceLabel(p.price)}
            </p>
          </div>
          {p.description && (
            <p className="mt-1 text-xs text-muted-foreground break-words whitespace-pre-line">
              {p.description}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
