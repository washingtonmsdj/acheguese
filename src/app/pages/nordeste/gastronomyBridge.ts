/**
 * Ponte entre o cardápio do portal (`PlaceMenu`, preços em centavos) e os contratos do motor
 * de Gastronomia do site (`core/business/types/gastronomyMenu`, preços em reais, ids de empresa).
 *
 * Por que existe: a vitrine do portal e o motor (cardápio, pedido, painel do lojista) precisam
 * falar o mesmo idioma. Quando o motor for ativado, os cardápios vêm dele (`engineToPlaceMenu`)
 * e a vitrine continua igual; antes disso, o portal usa `foodMenus.ts`.
 *
 * Só importa TIPOS do core. Não importa nada do módulo `modules/business/gastronomy`
 * (hoje pausado): ligar o motor ao shell público é uma decisão de ciclo de vida, não daqui.
 *
 * Mapeamento dos grupos de escolha do portal (min/max):
 *  - o primeiro grupo obrigatório de escolha única vira `variants` (tamanho, ponto…);
 *  - os demais viram `addons` (cada opção, quantidade máxima 1);
 *  - o desenho completo vai em `metadata.portalGroups`, então a volta é exata.
 */
import type {
  Json,
  MenuItemAddon,
  MenuItemVariant,
  MenuItemWithRelations,
  MenuWithCategories,
} from "@/core/business/types/gastronomyMenu";
import type { GastronomyProfile } from "@/core/business/types/gastronomy";
import type { MenuItem, MenuOptionGroup, PlaceMenu } from "./foodMenus";
import { brlAmountToCents, centsToBrlAmount } from "@/shared/utils/currency";

export type EngineOperation = Pick<
  GastronomyProfile,
  | "delivery_enabled"
  | "takeout_enabled"
  | "delivery_fee"
  | "minimum_order"
  | "delivery_time_min"
  | "delivery_time_max"
>;

export type EngineMenuBundle = {
  menu: MenuWithCategories;
  operation: EngineOperation;
};

/** Modos do portal ↔ modos do motor (`GastronomyFulfillmentMode`). */
export const FULFILLMENT_TO_ENGINE = { entrega: "delivery", retirada: "takeout" } as const;

// Conversão centavos↔reais pelo SSOT: preço corrompido (NaN/fora do
// inteiro seguro) lança em vez de virar priceCents NaN na vitrine.
const toReais = (cents: number) => centsToBrlAmount(cents);
const toCents = (reais: number) => brlAmountToCents(reais);
const toJson = (value: unknown): Json => JSON.parse(JSON.stringify(value)) as Json;

function stamp(updatedAt: string): string {
  return `${updatedAt}T00:00:00.000Z`;
}

function parseEstimate(estimate?: string): { min?: number; max?: number } {
  const nums = (estimate ?? "").match(/\d+/g)?.map(Number) ?? [];
  if (nums.length === 0) return {};
  return { min: nums[0], max: nums[nums.length - 1] };
}

function formatEstimate(min?: number, max?: number): string | undefined {
  if (min == null && max == null) return undefined;
  if (min != null && max != null && min !== max) return `${min}–${max} min`;
  return `${min ?? max} min`;
}

function isPortalGroups(value: unknown): value is MenuOptionGroup[] {
  return (
    Array.isArray(value) &&
    value.every(
      (g) =>
        g &&
        typeof g === "object" &&
        typeof (g as MenuOptionGroup).id === "string" &&
        typeof (g as MenuOptionGroup).title === "string" &&
        typeof (g as MenuOptionGroup).min === "number" &&
        typeof (g as MenuOptionGroup).max === "number" &&
        Array.isArray((g as MenuOptionGroup).options),
    )
  );
}

function itemToEngine(item: MenuItem, categoryId: string, order: number, at: string): MenuItemWithRelations {
  const groups = item.groups ?? [];
  const variantGroup = groups.find((g) => g.min >= 1 && g.max === 1);
  const common = { is_available: true, created_at: at, updated_at: at };

  const variants: MenuItemVariant[] = (variantGroup?.options ?? []).map((o, i) => ({
    id: o.id,
    item_id: item.id,
    name: o.name,
    price_adjustment: toReais(o.priceCents),
    is_default: i === 0,
    display_order: i,
    ...common,
  }));
  const addons: MenuItemAddon[] = groups
    .filter((g) => g !== variantGroup)
    .flatMap((g) => g.options)
    .map((o, i) => ({
      id: o.id,
      item_id: item.id,
      name: o.name,
      price: toReais(o.priceCents),
      max_quantity: 1,
      display_order: i,
      ...common,
    }));

  return {
    id: item.id,
    category_id: categoryId,
    name: item.name,
    description: item.description,
    base_price: toReais(item.priceCents),
    image_url: item.image,
    is_vegetarian: false,
    is_vegan: false,
    is_gluten_free: false,
    is_lactose_free: false,
    is_spicy: false,
    is_available: true,
    is_featured: Boolean(item.tag),
    display_order: order,
    metadata: toJson({ portalGroups: groups, tag: item.tag ?? null }),
    created_at: at,
    updated_at: at,
    variants,
    addons,
  };
}

/** Cardápio do portal → contratos do motor. `businessId` é o id da empresa no motor. */
export function placeMenuToEngine(businessId: string, menu: PlaceMenu): EngineMenuBundle {
  const at = stamp(menu.updatedAt);
  const menuId = `${businessId}:menu`;
  const estimate = parseEstimate(menu.delivery?.estimate);

  return {
    menu: {
      id: menuId,
      business_id: businessId,
      name: "Cardápio",
      is_active: true,
      display_order: 0,
      created_at: at,
      updated_at: at,
      categories: menu.sections.map((section, si) => ({
        id: section.id,
        menu_id: menuId,
        name: section.title,
        display_order: si,
        is_available: true,
        created_at: at,
        updated_at: at,
        items: section.items.map((item, ii) => itemToEngine(item, section.id, ii, at)),
      })),
    },
    operation: {
      delivery_enabled: menu.delivery !== null,
      takeout_enabled: menu.pickup,
      delivery_fee: menu.delivery?.feeCents != null ? toReais(menu.delivery.feeCents) : undefined,
      minimum_order: menu.delivery?.minOrderCents != null ? toReais(menu.delivery.minOrderCents) : undefined,
      delivery_time_min: estimate.min,
      delivery_time_max: estimate.max,
    },
  };
}

function groupsFromEngine(item: MenuItemWithRelations): MenuOptionGroup[] {
  const meta = item.metadata as { portalGroups?: unknown } | null;
  if (meta && typeof meta === "object" && isPortalGroups(meta.portalGroups)) return meta.portalGroups;

  const groups: MenuOptionGroup[] = [];
  const variants = (item.variants ?? []).filter((v) => v.is_available);
  const addons = (item.addons ?? []).filter((a) => a.is_available);
  if (variants.length) {
    groups.push({
      id: "opcao",
      title: "Opção",
      min: 1,
      max: 1,
      options: variants.map((v) => ({ id: v.id, name: v.name, priceCents: toCents(v.price_adjustment) })),
    });
  }
  if (addons.length) {
    groups.push({
      id: "adicionais",
      title: "Adicionais",
      min: 0,
      max: addons.length,
      options: addons.map((a) => ({ id: a.id, name: a.name, priceCents: toCents(a.price) })),
    });
  }
  return groups;
}

/**
 * Cardápio do motor → vitrine do portal. Itens e categorias indisponíveis não aparecem.
 * `payments` vem do perfil/checkout (o motor guarda isso fora do cardápio).
 */
export function engineToPlaceMenu(
  bundle: EngineMenuBundle,
  payments: string[],
  updatedAt = bundle.menu.updated_at.slice(0, 10),
): PlaceMenu {
  const { menu, operation } = bundle;
  const estimate = formatEstimate(operation.delivery_time_min, operation.delivery_time_max);

  return {
    updatedAt,
    payments,
    pickup: operation.takeout_enabled,
    delivery: operation.delivery_enabled
      ? {
          feeCents: operation.delivery_fee != null ? toCents(operation.delivery_fee) : null,
          minOrderCents: operation.minimum_order != null ? toCents(operation.minimum_order) : undefined,
          estimate,
        }
      : null,
    sections: [...menu.categories]
      .filter((c) => c.is_available)
      .sort((a, b) => a.display_order - b.display_order)
      .map((c) => ({
        id: c.id,
        title: c.name,
        items: [...c.items]
          .filter((i) => i.is_available)
          .sort((a, b) => a.display_order - b.display_order)
          .map<MenuItem>((i) => {
            const meta = i.metadata as { tag?: string | null } | null;
            const groups = groupsFromEngine(i);
            return {
              id: i.id,
              name: i.name,
              description: i.description,
              priceCents: toCents(i.base_price),
              image: i.image_url,
              tag: meta?.tag ?? (i.is_featured ? "Destaque" : undefined),
              groups: groups.length ? groups : undefined,
            };
          }),
      })),
  };
}
