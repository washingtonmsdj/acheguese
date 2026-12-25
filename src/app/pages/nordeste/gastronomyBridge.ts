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
import type { MenuItem, MenuOptionGroup, PlaceAttributes, PlaceMenu } from "./foodMenus";
import { brlAmountToCents, centsToBrlAmount } from "@/shared/utils/currency";
import { isMenuItemSellable } from "@/core/business/services/menuItemAvailability";

/**
 * Operação + atributos declarados do perfil. Os atributos são `Partial` no
 * bundle: o sentido portal→motor sem declaração omite os campos (ausência ≠
 * `false`/`"$"` fabricados); o perfil real do motor traz todos e a vitrine
 * recebe `PlaceMenu.attributes` completo.
 */
export type EngineOperation = Pick<
  GastronomyProfile,
  | "delivery_enabled"
  | "takeout_enabled"
  | "delivery_fee"
  | "minimum_order"
  | "delivery_time_min"
  | "delivery_time_max"
> &
  Partial<PlaceAttributes>;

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
  // Validação estrita (fail-closed): metadata corrompida não pode furar o
  // SSOT de moeda nem virar opção vendável. Qualquer desvio ⇒ o chamador
  // reconstrói os grupos de variantes/adicionais do motor.
  return (
    Array.isArray(value) &&
    value.every((g) => {
      if (!g || typeof g !== "object") return false;
      const group = g as MenuOptionGroup;
      return (
        typeof group.id === "string" &&
        group.id.length > 0 &&
        typeof group.title === "string" &&
        Number.isSafeInteger(group.min) &&
        Number.isSafeInteger(group.max) &&
        group.min >= 0 &&
        group.max >= group.min &&
        Array.isArray(group.options) &&
        group.options.every(
          (o) =>
            o &&
            typeof o === "object" &&
            typeof o.id === "string" &&
            o.id.length > 0 &&
            typeof o.name === "string" &&
            Number.isSafeInteger(o.priceCents) &&
            o.priceCents >= 0,
        )
      );
    })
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
      // Sem atributos declarados, nenhum campo entra: não fabricar false/"$".
      ...(menu.attributes ?? {}),
      delivery_enabled: menu.delivery !== null,
      takeout_enabled: menu.pickup,
      delivery_fee: menu.delivery?.feeCents != null ? toReais(menu.delivery.feeCents) : undefined,
      minimum_order: menu.delivery?.minOrderCents != null ? toReais(menu.delivery.minOrderCents) : undefined,
      delivery_time_min: estimate.min,
      delivery_time_max: estimate.max,
    },
  };
}

/** `null` = item não vendável (grupo obrigatório sem opção disponível). */
function groupsFromEngine(item: MenuItemWithRelations): MenuOptionGroup[] | null {
  const meta = item.metadata as { portalGroups?: unknown } | null;
  if (meta && typeof meta === "object" && isPortalGroups(meta.portalGroups)) {
    // Variante/adicional indisponível no motor sai também do desenho do
    // portal; grupo obrigatório que fica sem opção suficiente derruba o
    // item (fail-closed), nunca vende sem a escolha exigida.
    const unavailable = new Set([
      ...(item.variants ?? []).filter((v) => !v.is_available).map((v) => v.id),
      ...(item.addons ?? []).filter((a) => !a.is_available).map((a) => a.id),
    ]);
    const groups = meta.portalGroups
      .map((g) => ({ ...g, options: g.options.filter((o) => !unavailable.has(o.id)) }))
      .filter((g) => g.options.length > 0);
    if (groups.some((g) => g.options.length < g.min)) return null;
    if (meta.portalGroups.some((g) => g.min >= 1 && !groups.some((kept) => kept.id === g.id))) return null;
    return groups;
  }

  const groups: MenuOptionGroup[] = [];
  const variants = (item.variants ?? []).filter((v) => v.is_available && v.price_adjustment >= 0);
  const addons = (item.addons ?? []).filter((a) => a.is_available && a.price >= 0);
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

const PRICE_RANGES: ReadonlySet<string> = new Set(["$", "$$", "$$$", "$$$$"]);
const ATTRIBUTE_BOOLEANS = [
  "dine_in_enabled",
  "accepts_reservations",
  "has_parking",
  "has_wifi",
  "has_accessibility",
  "has_kids_area",
  "has_live_music",
] as const;

/**
 * Atributos completos do perfil → vitrine, cópia 1:1. Recorte incompleto ou
 * fora do contrato (ex.: bundle portal→motor sem declaração) devolve
 * `undefined`: a vitrine não inventa o que falta nem exibe meia declaração.
 */
function attributesFromOperation(operation: EngineOperation): PlaceAttributes | undefined {
  const { cuisine_type, cuisine_subtypes, price_range, seating_capacity } = operation;
  if (typeof cuisine_type !== "string" || !cuisine_type.trim()) return undefined;
  if (!Array.isArray(cuisine_subtypes) || !cuisine_subtypes.every((s) => typeof s === "string")) {
    return undefined;
  }
  if (typeof price_range !== "string" || !PRICE_RANGES.has(price_range)) return undefined;
  if (!ATTRIBUTE_BOOLEANS.every((field) => typeof operation[field] === "boolean")) {
    return undefined;
  }
  const attributes: PlaceAttributes = {
    cuisine_type,
    cuisine_subtypes: [...cuisine_subtypes],
    price_range,
    dine_in_enabled: operation.dine_in_enabled as boolean,
    accepts_reservations: operation.accepts_reservations as boolean,
    has_parking: operation.has_parking as boolean,
    has_wifi: operation.has_wifi as boolean,
    has_accessibility: operation.has_accessibility as boolean,
    has_kids_area: operation.has_kids_area as boolean,
    has_live_music: operation.has_live_music as boolean,
  };
  if (typeof seating_capacity === "number" && Number.isFinite(seating_capacity)) {
    attributes.seating_capacity = seating_capacity;
  }
  return attributes;
}

/**
 * Cardápio do motor → vitrine do portal. Itens e categorias indisponíveis não aparecem,
 * nem categoria que ficou sem itens disponíveis. `payments` vem do perfil/checkout
 * (o motor guarda isso fora do cardápio); atributos declarados atravessam 1:1.
 */
export function engineToPlaceMenu(
  bundle: EngineMenuBundle,
  payments: string[],
  updatedAt = bundle.menu.updated_at.slice(0, 10),
): PlaceMenu {
  const { menu, operation } = bundle;
  const estimate = formatEstimate(operation.delivery_time_min, operation.delivery_time_max);
  const attributes = attributesFromOperation(operation);

  return {
    updatedAt,
    payments,
    ...(attributes ? { attributes } : {}),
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
          // Preço ≤ 0 não é vendável (fail-closed, matriz 6.1) e estoque
          // declarado esgotado também sai da vitrine (onda277).
          .filter((i) => isMenuItemSellable(i) && toCents(i.base_price) > 0)
          .sort((a, b) => a.display_order - b.display_order)
          .flatMap<MenuItem>((i) => {
            const meta = i.metadata as { tag?: string | null } | null;
            const groups = groupsFromEngine(i);
            if (groups === null) return [];
            return [
              {
                id: i.id,
                name: i.name,
                description: i.description,
                priceCents: toCents(i.base_price),
                image: i.image_url,
                tag: meta?.tag ?? (i.is_featured ? "Destaque" : undefined),
                groups: groups.length ? groups : undefined,
              },
            ];
          }),
      }))
      // Seção que ficou sem item vendável não exibe título vazio.
      .filter((s) => s.items.length > 0),
  };
}
