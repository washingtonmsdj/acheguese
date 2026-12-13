import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const DRAWER = "src/modules/business/gastronomy/components/MenuItemDetailDrawer.tsx";
const NEIGHBORHOOD_MANAGER =
  "src/modules/business/gastronomy/components/delivery/NeighborhoodManager.tsx";
const PIZZA_BUILDER =
  "src/modules/business/gastronomy/niches/pizzaria/components/PizzaPredefinedBuilder.tsx";
const HERO_SECTION = "src/modules/business/gastronomy/pages/GastronomyDetailHeroSection.tsx";
const CHECKOUT_SECTIONS = "src/modules/business/gastronomy/checkout/CheckoutSections.tsx";
const SHARE_DIALOG = "src/modules/business/gastronomy/components/GastronomyShareDialog.tsx";
const DELIVERY_AREA_CARD =
  "src/modules/business/gastronomy/components/delivery/DeliveryAreaCard.tsx";
const EXCEPTIONS_MANAGER =
  "src/modules/business/gastronomy/components/hours/ExceptionsManager.tsx";
const ORDER_TRACKING_CARD =
  "src/modules/business/gastronomy/components/orders/OrderTrackingCard.tsx";
const ORDER_DETAILS_PAGE = "src/modules/business/gastronomy/pages/OrderDetailsPage.tsx";
const ITEM_FORM_FIELDS = "src/modules/business/gastronomy/components/menu/ItemFormFields.tsx";

const ICON_44 = /size="icon" className="h-11 w-11"/g;

describe("travas de fonte — steppers do drawer do item (onda 7)", () => {
  const source = read(DRAWER);

  it("os 4 steppers (adicionais ×2 e quantidade ×2) têm 44px", () => {
    expect(source.match(ICON_44)).toHaveLength(4);
    expect(source.match(/size="icon"/g)).toHaveLength(4);
  });

  it("os aria-labels dos steppers seguem presentes", () => {
    expect(source).toContain("Remover ${addon.name}");
    expect(source).toContain("Adicionar ${addon.name}");
    expect(source).toContain('aria-label="Diminuir quantidade"');
    expect(source).toContain('aria-label="Aumentar quantidade"');
  });
});

describe("travas de fonte — botões-ícone de gestão (onda 7)", () => {
  it("NeighborhoodManager: fechar, excluir e fechar formulário têm 44px", () => {
    const source = read(NEIGHBORHOOD_MANAGER);
    expect(source.match(ICON_44)).toHaveLength(3);
    expect(source.match(/size="icon"/g)).toHaveLength(3);
    expect(source).toContain("onClick={onClose}");
    expect(source).toContain("setNeighborhoodToDelete(n)");
  });

  it("DeliveryAreaCard: editar e excluir área têm 44px", () => {
    const source = read(DELIVERY_AREA_CARD);
    expect(source.match(ICON_44)).toHaveLength(2);
    expect(source.match(/size="icon"/g)).toHaveLength(2);
  });

  it("ExceptionsManager: excluir exceção e fechar formulário têm 44px", () => {
    const source = read(EXCEPTIONS_MANAGER);
    expect(source.match(ICON_44)).toHaveLength(2);
    expect(source.match(/size="icon"/g)).toHaveLength(2);
  });

  it("CheckoutSections: remover item do checkout tem 44px", () => {
    const source = read(CHECKOUT_SECTIONS);
    expect(source.match(ICON_44)).toHaveLength(1);
    expect(source).toContain("Remover ${item.name}");
  });

  it("OrderTrackingCard: atualizar rastreamento tem 44px", () => {
    const source = read(ORDER_TRACKING_CARD);
    expect(source.match(ICON_44)).toHaveLength(1);
    expect(source).toContain('aria-label="Atualizar rastreamento"');
  });

  it("OrderDetailsPage: botão voltar tem 44px", () => {
    const source = read(ORDER_DETAILS_PAGE);
    expect(source.match(ICON_44)).toHaveLength(1);
    expect(source).toContain('aria-label="Voltar para pedidos"');
  });

  it("GastronomyShareDialog: copiar link tem 44px", () => {
    const source = read(SHARE_DIALOG);
    // Onda 14: o botão ganhou aria-label — a trava segue exigindo os 44px.
    expect(source).toContain(
      '<Button variant="outline" size="icon" className="h-11 w-11" aria-label="Copiar link" onClick={copyLink}>',
    );
    expect(source.match(/size="icon"/g)).toHaveLength(1);
  });
});

describe("travas de fonte — pizzaria e hero (onda 7)", () => {
  it("PizzaPredefinedBuilder: remover sabor adicional tem 44px, sem h-10 w-10", () => {
    const source = read(PIZZA_BUILDER);
    expect(source).not.toContain("h-10 w-10");
    expect(source).toContain('className="h-11 w-11 shrink-0"');
    expect(source).toContain("removeAdditionalFlavor(index)");
    // steppers de extras da onda 6 seguem a 44px (+ steppers de quantidade da onda 8)
    expect(source.match(/className="h-11 w-11"/g)).toHaveLength(4);
  });

  it("GastronomyDetailHeroSection: voltar, favoritar e compartilhar têm 44px", () => {
    const source = read(HERO_SECTION);
    expect(source).not.toContain("h-10 w-10");
    expect(source.match(/h-11 w-11/g)).toHaveLength(3);
    expect(source).toContain('aria-label="Voltar"');
    expect(source).toContain('aria-label="Compartilhar estabelecimento"');
  });
});

describe("travas de fonte — formulário de item da empresa (onda 7)", () => {
  it("ItemFormFields: SelectTrigger do ajuste da imagem tem 44px, sem h-8", () => {
    const source = read(ITEM_FORM_FIELDS);
    expect(source).not.toContain('<SelectTrigger className="h-8">');
    expect(source).toContain('<SelectTrigger className="h-11">');
    expect(source).toContain('placeholder="Ajuste da imagem"');
  });
});
