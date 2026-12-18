/**
 * ItemCard — Card de item do cardápio
 */

import { Card, CardContent } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { Switch } from '@/shared/components/ui/switch';
import { Pencil, Trash2, Image as ImageIcon, Clock, PackageX } from 'lucide-react';
import type { MenuItem } from '@/core/business/services/MenuService';
import {
  isMenuItemSellable,
  isMenuItemSoldOut,
} from '@/core/business/services/menuItemAvailability';
import { formatBrl } from '../../utils/currency';

interface ItemCardProps {
  item: MenuItem;
  onEdit: (item: MenuItem) => void;
  onDelete: (itemId: string) => void;
  onToggleAvailability: (itemId: string, isAvailable: boolean) => void;
  onMarkSoldOut: (itemId: string) => void;
  layout?: 'list' | 'grid';
}

export function ItemCard({
  item,
  onEdit,
  onDelete,
  onToggleAvailability,
  onMarkSoldOut,
  layout = 'list',
}: ItemCardProps) {
  const nutritionalInfo =
    item.nutritional_info && typeof item.nutritional_info === 'object'
      ? (item.nutritional_info as Record<string, unknown>)
      : {};

  const isVegan = nutritionalInfo.is_vegan === true;
  const isVegetarian = nutritionalInfo.is_vegetarian === true;
  const isGlutenFree = nutritionalInfo.is_gluten_free === true;
  const isLactoseFree = nutritionalInfo.is_lactose_free === true;
  const isSpicy = nutritionalInfo.is_spicy === true;

  const isSoldOut = isMenuItemSoldOut(item);
  const isSellable = isMenuItemSellable(item);
  const hasLowStock =
    typeof item.stock_quantity === 'number' &&
    typeof item.stock_alert_threshold === 'number' &&
    item.stock_quantity > 0 &&
    item.stock_quantity <= item.stock_alert_threshold;
  const isGrid = layout === 'grid';

  const statusBadges = (
    <div className="pointer-events-none absolute inset-x-2 top-2 z-10 flex flex-wrap items-start gap-1">
      {item.is_featured && <Badge variant="secondary" className="text-[0.625rem]">Destaque</Badge>}
      {!item.is_available && !isSoldOut && <Badge variant="outline" className="text-[0.625rem]">Pausado</Badge>}
      {isSoldOut && (
        <Badge variant="outline" className="border-red-200 bg-red-50 text-[0.625rem] text-red-700">
          Esgotado
        </Badge>
      )}
      {hasLowStock && (
        <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[0.625rem] text-amber-700">
          Estoque baixo
        </Badge>
      )}
    </div>
  );

  return (
    <Card className={isGrid ? 'h-full' : undefined}>
      <CardContent className={isGrid ? 'h-full p-2' : 'p-4'}>
        <div className={isGrid ? 'flex h-full flex-col gap-1.5' : 'flex gap-4'}>
          <div className={isGrid ? 'w-full flex-shrink-0' : 'w-24 flex-shrink-0'}>
            <div className={isGrid ? 'relative aspect-[2/1] w-full overflow-hidden rounded-lg bg-muted' : 'relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-muted'}>
              {item.image_url ? (
                <img src={item.image_url} alt={item.name} className="h-full w-full object-cover" />
              ) : (
                <ImageIcon className="h-8 w-8 text-muted-foreground" />
              )}
              {statusBadges}
            </div>
          </div>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <div className="mb-1 flex min-w-0 items-center gap-1 sm:gap-2">
                  <h4 className={isGrid ? 'truncate text-xs font-semibold sm:text-base' : 'min-w-0 flex-1 truncate font-medium'}>{item.name}</h4>
                </div>
                {item.description && !isGrid && (
                  <p className="line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                <Button variant="ghost" size="sm" aria-label={`Editar ${item.name}`} onClick={() => onEdit(item)} className="h-11 w-11 p-0">
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button variant="ghost" size="sm" aria-label={`Excluir ${item.name}`} onClick={() => onDelete(item.id)} className="h-11 w-11 p-0">
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            <div className={isGrid ? 'mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 sm:gap-4' : 'mt-2 flex items-center gap-4'}>
              <span className={isGrid ? 'text-sm font-semibold text-primary sm:text-lg' : 'text-lg font-semibold text-primary'}>{formatBrl(item.price)}</span>

              {item.preparation_time_min && (
                <div className={isGrid ? 'flex items-center gap-1 text-[0.6875rem] text-muted-foreground sm:text-sm' : 'flex items-center gap-1 text-sm text-muted-foreground'}>
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  {item.preparation_time_min} min
                </div>
              )}

              {item.stock_quantity !== null && (
                <span className={isGrid ? (isSoldOut ? 'text-[0.6875rem] font-medium text-red-700 sm:text-sm' : 'text-[0.6875rem] text-muted-foreground sm:text-sm') : (isSoldOut ? 'text-sm font-medium text-red-700' : 'text-sm text-muted-foreground')}>
                  Estoque: {item.stock_quantity}
                </span>
              )}
            </div>

            <div className={isGrid ? 'hidden' : 'mt-2 flex flex-wrap gap-1'}>
              {isVegan && <Badge variant="outline" className="text-xs">Vegano</Badge>}
              {isVegetarian && !isVegan && <Badge variant="outline" className="text-xs">Vegetariano</Badge>}
              {isGlutenFree && <Badge variant="outline" className="text-xs">Sem gluten</Badge>}
              {isLactoseFree && <Badge variant="outline" className="text-xs">Sem lactose</Badge>}
              {isSpicy && <Badge variant="outline" className="text-xs">Picante</Badge>}
              {item.tags && item.tags.length > 0 && item.tags.map((tag) => (
                <Badge key={tag} variant="outline" className="text-xs">
                  {tag}
                </Badge>
              ))}
            </div>

            <div className={isGrid ? 'mt-auto flex items-center justify-between gap-2 border-t pt-2 sm:mt-3 sm:gap-3 sm:pt-3' : 'mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3'}>
              <div className="flex items-center gap-2">
                <Switch
              className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                  aria-label={`${isSellable ? 'Desativar' : 'Ativar'} disponibilidade de ${item.name}`}
                  checked={isSellable}
                  disabled={isSoldOut}
                  onCheckedChange={(checked) => onToggleAvailability(item.id, checked)}
                />
                <span className={isGrid ? 'sr-only lg:not-sr-only lg:text-sm lg:text-muted-foreground' : 'text-sm text-muted-foreground'}>
                  {isSoldOut ? 'Esgotado — reponha o estoque para vender' : isSellable ? 'Disponível para venda' : 'Pausado no cardápio'}
                </span>
              </div>
              {!isSoldOut && (
                <Button type="button" variant="outline" size="sm" aria-label={`Marcar ${item.name} como esgotado`} onClick={() => onMarkSoldOut(item.id)} className={isGrid ? 'h-11 w-11 p-0 lg:h-11 lg:w-auto lg:px-3' : 'h-11'}>
                  <PackageX className="h-4 w-4 lg:mr-2" aria-hidden="true" />
                  <span className={isGrid ? 'hidden lg:inline' : undefined}>Marcar esgotado</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
