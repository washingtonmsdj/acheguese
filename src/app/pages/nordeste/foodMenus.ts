/**
 * Cardápios dos estabelecimentos da Gastronomia.
 *
 * Regra do projeto: só entra dado verificado, com fonte. Por isso `MENUS` começa vazio:
 * cada estabelecimento passa a ter pedido online quando o cardápio dele é cadastrado
 * (pelo próprio dono, na Central) e conferido pela equipe. Preços ficam em centavos.
 */

import type { GastronomyProfile } from "@/core/business/types/gastronomy";
import { DEMO_MENU } from "./dev/demoMenu";

/**
 * Atributos declarados pelo lojista no motor (setup do Gestor), na forma do
 * SSOT (`GastronomyProfile`): a ponte copia 1:1, sem segundo vocabulário.
 * Ausência do objeto = nada declarado; `false` é default de formulário e
 * nunca vira afirmação pública negativa na vitrine.
 */
export type PlaceAttributes = Pick<
  GastronomyProfile,
  | "cuisine_type"
  | "cuisine_subtypes"
  | "price_range"
  | "dine_in_enabled"
  | "accepts_reservations"
  | "has_parking"
  | "has_wifi"
  | "has_accessibility"
  | "has_kids_area"
  | "has_live_music"
  | "seating_capacity"
>;

/** Rótulos da vitrine para os atributos positivos declarados (mapa único). */
const ATTRIBUTE_LABELS: ReadonlyArray<readonly [keyof PlaceAttributes, string]> = [
  ["dine_in_enabled", "Atendimento no local"],
  ["accepts_reservations", "Aceita reservas"],
  ["has_parking", "Estacionamento"],
  ["has_wifi", "Wi-Fi"],
  ["has_accessibility", "Acessibilidade"],
  ["has_kids_area", "Área kids"],
  ["has_live_music", "Música ao vivo"],
];

/**
 * Só o positivo declarado aparece: atributo `false`/ausente não gera rótulo
 * (nem "sem Wi-Fi"). Capacidade só quando informada e maior que zero.
 */
export function placeAttributeLabels(attributes: PlaceAttributes): string[] {
  const labels = ATTRIBUTE_LABELS.filter(([field]) => attributes[field] === true).map(
    ([, label]) => label,
  );
  const capacity = attributes.seating_capacity;
  if (typeof capacity === "number" && Number.isFinite(capacity) && capacity > 0) {
    labels.push(`${Math.trunc(capacity)} lugares`);
  }
  return labels;
}

export type MenuOption = { id: string; name: string; priceCents: number };

/** Grupo de escolhas de um item (tamanho, adicionais, ponto da carne…). */
export type MenuOptionGroup = {
  id: string;
  title: string;
  /** Mínimo de escolhas (0 = opcional). */
  min: number;
  /** Máximo de escolhas (1 = escolha única). */
  max: number;
  options: MenuOption[];
};

export type MenuItem = {
  id: string;
  name: string;
  description?: string;
  priceCents: number;
  /** Foto do prato, quando o estabelecimento enviar. */
  image?: string;
  /** Destaque curto, ex.: "Mais pedido". */
  tag?: string;
  groups?: MenuOptionGroup[];
};

export type MenuSection = { id: string; title: string; items: MenuItem[] };

export type PlaceMenu = {
  /** Data da última conferência, AAAA-MM-DD. */
  updatedAt: string;
  sections: MenuSection[];
  /** `null` = o estabelecimento não entrega. `feeCents: null` = taxa combinada na hora. */
  delivery: { feeCents: number | null; minOrderCents?: number; estimate?: string } | null;
  pickup: boolean;
  /** Formas de pagamento aceitas, como o estabelecimento informou. */
  payments: string[];
  /** Atributos declarados no motor; ausente = lugar sem vínculo/sem declaração. */
  attributes?: PlaceAttributes;
  /** Cardápio fictício de demonstração (só existe em desenvolvimento). */
  demo?: boolean;
};

export const MENUS: Record<number, PlaceMenu> = {};

/** Id do estabelecimento de demonstração (só existe em desenvolvimento, nunca é listado). */
export const DEMO_PLACE_ID = -1;

if (import.meta.env.DEV) {
  // Import estatico sob guarda DEV: o build de producao elimina o ramo e o modulo.
  MENUS[DEMO_PLACE_ID] = DEMO_MENU;
}

export function getMenuById(placeId: number): PlaceMenu | null {
  const menu = MENUS[placeId];
  return menu && menu.sections.some((s) => s.items.length > 0) ? menu : null;
}

