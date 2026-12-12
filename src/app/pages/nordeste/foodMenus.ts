/**
 * Cardápios dos estabelecimentos da Gastronomia.
 *
 * Regra do projeto: só entra dado verificado, com fonte. Por isso `MENUS` começa vazio:
 * cada estabelecimento passa a ter pedido online quando o cardápio dele é cadastrado
 * (pelo próprio dono, na Central) e conferido pela equipe. Preços ficam em centavos.
 */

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
  MENUS[DEMO_PLACE_ID] = {
    updatedAt: "2026-12-11",
    demo: true,
    delivery: { feeCents: 500, minOrderCents: 2000, estimate: "30–45 min" },
    pickup: true,
    payments: ["Pix", "Dinheiro", "Cartão na entrega"],
    sections: [
      {
        id: "pratos",
        title: "Pratos do dia",
        items: [
          {
            id: "prato-exemplo",
            name: "Prato exemplo",
            description: "Item fictício só para demonstrar o cardápio digital.",
            priceCents: 2200,
            tag: "Mais pedido",
            groups: [
              {
                id: "acompanhamento",
                title: "Acompanhamento",
                min: 1,
                max: 1,
                options: [
                  { id: "arroz", name: "Arroz e feijão", priceCents: 0 },
                  { id: "salada", name: "Salada", priceCents: 0 },
                ],
              },
              {
                id: "extras",
                title: "Adicionais",
                min: 0,
                max: 2,
                options: [
                  { id: "ovo", name: "Ovo", priceCents: 300 },
                  { id: "farofa", name: "Farofa", priceCents: 200 },
                  { id: "vinagrete", name: "Vinagrete", priceCents: 200 },
                ],
              },
            ],
          },
          { id: "marmita-exemplo", name: "Marmita exemplo", description: "Outro item fictício, sem opções.", priceCents: 1800 },
        ],
      },
      {
        id: "bebidas",
        title: "Bebidas",
        items: [
          { id: "suco-exemplo", name: "Suco exemplo", priceCents: 700 },
          { id: "refri-exemplo", name: "Refrigerante exemplo", description: "Lata 350 ml.", priceCents: 600 },
        ],
      },
    ],
  };
}

export function getMenuById(placeId: number): PlaceMenu | null {
  const menu = MENUS[placeId];
  return menu && menu.sections.some((s) => s.items.length > 0) ? menu : null;
}

