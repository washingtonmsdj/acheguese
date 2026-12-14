/**
 * Cardapio ficticio de demonstracao, somente em desenvolvimento.
 * Precos de exemplo nao sao catalogo real: ficam isolados em dev/ para
 * nao contaminar o SSOT de precos do runtime.
 */

import type { PlaceMenu } from "../foodMenus";

export const DEMO_MENU: PlaceMenu = {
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
