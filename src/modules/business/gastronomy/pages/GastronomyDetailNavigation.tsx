import { useEffect, useRef } from "react";
import { ShoppingBag, Store, Truck } from "lucide-react";

import { ScrollArea, ScrollBar } from "@/shared/components/ui/scroll-area";
import { Separator } from "@/shared/components/ui/separator";
import { cn } from "@/shared/utils/cn";

import type { MenuCategory } from "../types";
import { formatBrl } from "../utils/currency";

interface ServiceBarProps {
  profile: {
    delivery_enabled: boolean;
    takeout_enabled: boolean;
    dine_in_enabled: boolean;
    delivery_fee?: number | null;
    minimum_order?: number | null;
  };
}

export function ServiceBar({ profile }: ServiceBarProps) {
  const serviceModes = [
    profile.delivery_enabled && {
      label: "Entrega",
      icon: Truck,
      color: "text-territory-success",
      bgColor: "bg-territory-success/10",
    },
    profile.takeout_enabled && {
      label: "Retirada",
      icon: ShoppingBag,
      color: "text-territory-warning",
      bgColor: "bg-territory-warning/10",
    },
    profile.dine_in_enabled && {
      label: "No local",
      icon: Store,
      color: "text-territory-brand",
      bgColor: "bg-territory-brand/10",
    },
  ].filter(Boolean) as Array<{
    label: string;
    icon: typeof Truck;
    color: string;
    bgColor: string;
  }>;
  // Sem modo provado, nenhum modo é afirmado: loja sem delivery/retirada/
  // local não vira "No local" inventado. Idem taxa: ausente (coluna
  // anulável) não é R$ 0,00; zero provado continua exibido.
  const deliveryFee =
    profile.delivery_enabled &&
    typeof profile.delivery_fee === "number" &&
    Number.isFinite(profile.delivery_fee) &&
    profile.delivery_fee >= 0
      ? profile.delivery_fee
      : null;
  const minimumOrder =
    typeof profile.minimum_order === "number" &&
    Number.isFinite(profile.minimum_order) &&
    profile.minimum_order > 0
      ? profile.minimum_order
      : null;

  if (serviceModes.length === 0 && deliveryFee === null && minimumOrder === null) {
    return null;
  }

  return (
    <div className="sticky top-0 z-30 border-b border-territory-border bg-territory-surface/95 text-territory-ink backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between py-3">
          <div className="flex items-center gap-3">
            {serviceModes.map((mode) => (
              <div
                key={mode.label}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium",
                  mode.bgColor,
                  mode.color,
                )}
              >
                <mode.icon className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{mode.label}</span>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-3 text-sm">
            {deliveryFee !== null ? (
              <div className="flex items-center gap-1.5 text-territory-muted">
                <span className="text-territory-muted/75">Taxa:</span>
                <span className="font-medium text-territory-ink">
                  {formatBrl(deliveryFee)}
                </span>
              </div>
            ) : null}
            {minimumOrder !== null ? (
              <>
                {deliveryFee !== null ? (
                  <Separator orientation="vertical" className="h-4 bg-territory-border" />
                ) : null}
                <div className="flex items-center gap-1.5 text-territory-muted">
                  <span className="text-territory-muted/75">Mín:</span>
                  <span className="font-medium text-territory-ink">
                    {formatBrl(minimumOrder)}
                  </span>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

interface CategoryNavProps {
  categories: MenuCategory[];
  activeCategory: string | null;
  onSelect: (id: string) => void;
  itemCounts: Record<string, number>;
}

export function CategoryNav({
  categories,
  activeCategory,
  onSelect,
  itemCounts,
}: CategoryNavProps) {
  const buttonRefs = useRef(new Map<string, HTMLButtonElement>());

  // Categoria sem item leva a uma seção vazia: fora do trilho.
  const visibleCategories = categories.filter(
    (category) => (itemCounts[category.id] ?? 0) > 0,
  );

  // O chip ativo precisa estar visível no trilho horizontal: ao trocar a
  // categoria ativa (toque ou atualização do cardápio), rola o trilho até ele.
  useEffect(() => {
    if (!activeCategory) return;
    const button = buttonRefs.current.get(activeCategory);
    if (!button) return;
    const reduceMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    button.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [activeCategory, visibleCategories.length]);

  if (visibleCategories.length === 0) return null;

  return (
    <div className="sticky top-[73px] z-20 border-b border-territory-border bg-territory-surface/95 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <ScrollArea className="w-full">
          <div className="flex gap-2 py-3">
            {visibleCategories.map((category) => {
              const count = itemCounts[category.id] ?? 0;
              const isActive = activeCategory === category.id;

              return (
                <button
                  key={category.id}
                  ref={(element) => {
                    if (element) buttonRefs.current.set(category.id, element);
                    else buttonRefs.current.delete(category.id);
                  }}
                  type="button"
                  onClick={() => onSelect(category.id)}
                  aria-current={isActive ? "true" : undefined}
                  className={cn(
                    "relative inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full border px-4 py-2 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand",
                    isActive
                      ? "border-territory-brand bg-territory-brand text-territory-on-image shadow-sm"
                      : "border-territory-border bg-territory-raised text-territory-muted hover:border-territory-brand/35 hover:text-territory-ink",
                  )}
                >
                  {category.name}
                  {count > 0 ? (
                    <span
                      className={cn(
                        "ml-1.5 text-xs",
                        isActive
                          ? "text-territory-on-image/75"
                          : "text-territory-muted/70",
                      )}
                    >
                      {count}
                    </span>
                  ) : null}
                  {isActive ? (
                    <span className="absolute -bottom-3 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-territory-brand" />
                  ) : null}
                </button>
              );
            })}
          </div>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
      </div>
    </div>
  );
}
