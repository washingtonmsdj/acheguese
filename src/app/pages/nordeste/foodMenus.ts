/**
 * Cardápios dos estabelecimentos da Gastronomia.
 *
 * Regra do projeto: só entra dado verificado, com fonte. Por isso `MENUS` começa vazio:
 * cada estabelecimento passa a ter pedido online quando o cardápio dele é cadastrado
 * (pelo próprio dono, na Central) e conferido pela equipe. Preços ficam em centavos.
 */

import { DEMO_MENU } from "./dev/demoMenu";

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

