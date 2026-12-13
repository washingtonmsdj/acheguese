import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const SHARE_DIALOG = `${BASE}/components/GastronomyShareDialog.tsx`;
const MENU_ITEM_CARD = `${BASE}/components/MenuItemCard.tsx`;
const PLAN_WIDGET = `${BASE}/components/PlanStatusWidget.tsx`;
const REVIEW_CARD = `${BASE}/components/ReviewCard.tsx`;
const REVIEW_FORM = `${BASE}/components/ReviewForm.tsx`;
const UPGRADE_PROMPT = `${BASE}/components/UpgradePrompt.tsx`;
const DELIVERY_AREA_CARD = `${BASE}/components/delivery/DeliveryAreaCard.tsx`;
const HOURS_FORM = `${BASE}/components/hours/BusinessHoursForm.tsx`;
const CATEGORY_LIST = `${BASE}/components/menu/CategoryList.tsx`;
const ITEM_CARD = `${BASE}/components/menu/ItemCard.tsx`;
const ITEM_FORM_FIELDS = `${BASE}/components/menu/ItemFormFields.tsx`;
const DESTINATION_PANEL = `${BASE}/components/GastronomyDeliveryDestinationPanel.tsx`;
const PIZZA_ADMIN = `${BASE}/niches/pizzaria/components/PizzaAdminPanel.tsx`;
const PIZZA_BUILDER = `${BASE}/niches/pizzaria/components/PizzaBuilder.tsx`;
const PIZZA_PREDEFINED = `${BASE}/niches/pizzaria/components/PizzaPredefinedBuilder.tsx`;
const MENU_MANAGEMENT = `${BASE}/pages/MenuManagementPage.tsx`;
const MY_FAVORITES = `${BASE}/pages/MyFavoritesPage.tsx`;
const PROXIMITY_ALERT = `${BASE}/pages/landing/components/ProximityAlert.tsx`;

describe("travas de fonte — botões de texto size sm (onda 8)", () => {
  it("ShareDialog: Baixar QR Code tem 44px", () => {
    const source = read(SHARE_DIALOG);
    expect(source).toContain(
      '<Button variant="outline" size="sm" className="h-11" onClick={downloadQRCode}>',
    );
  });

  it("MenuItemCard: botão Adicionar/Indisponível tem 44px", () => {
    const source = read(MENU_ITEM_CARD);
    expect(source).toContain('size="sm"\n                className="h-11"');
    expect(source).toContain("handleSelect()");
  });

  it("PlanStatusWidget e UpgradePrompt: Fazer Upgrade tem 44px", () => {
    expect(read(PLAN_WIDGET)).toContain(
      '<Button size="sm" variant="default" className="h-11">',
    );
    expect(read(UPGRADE_PROMPT)).toContain(
      '<Button size="sm" variant="outline" className="h-11">',
    );
  });

  it("ReviewCard: votos útil/não útil saem de h-7 para 44px", () => {
    const source = read(REVIEW_CARD);
    expect(source).not.toContain('className="h-7 gap-1 px-2"');
    expect(source.match(/className="h-11 gap-1 px-2"/g)).toHaveLength(2);
    expect(source).toContain("onVote(true)");
    expect(source).toContain("onVote(false)");
  });

  it("ReviewForm: enviar fotos tem 44px", () => {
    const source = read(REVIEW_FORM);
    expect(source).toContain('size="sm"\n              className="h-11"');
    expect(source).toContain("fileInputRef.current?.click()");
  });

  it("DeliveryAreaCard: expandir bairros tem 44px", () => {
    const source = read(DELIVERY_AREA_CARD);
    // Onda 18: o botão ganhou aria-expanded entre o className e o onClick;
    // o assert acompanha o novo formato, a intenção dos 44px segue a mesma.
    expect(source).toContain(
      'size="sm"\n              className="h-11"\n              aria-expanded={isExpanded}\n              onClick={() => setIsExpanded(!isExpanded)}',
    );
  });

  it("BusinessHoursForm: copiar horário para todos tem 44px", () => {
    const source = read(HOURS_FORM);
    expect(source).toContain('className="h-11 text-xs"');
    expect(source).toContain("handleCopyToAll(day.day_of_week)");
  });
});

describe("travas de fonte — gestão de cardápio (onda 8)", () => {
  it("CategoryList: nova categoria 44px e editar/excluir 44×44px", () => {
    const source = read(CATEGORY_LIST);
    expect(source).toContain(
      '<Button onClick={onCreate} size="sm" className="h-11" disabled={!canCreate}>',
    );
    expect(source.match(/className="h-11 w-11"/g)).toHaveLength(2);
    expect(source).toContain("onEdit(category)");
    expect(source).toContain("onDelete(category.id)");
  });

  it("ItemCard: editar/excluir sem h-9 e esgotado a 44px também no lg", () => {
    const source = read(ITEM_CARD);
    expect(source).not.toContain("h-9");
    expect(source.match(/className="h-11 w-11 p-0"/g)).toHaveLength(2);
    expect(source).toContain("lg:h-11 lg:w-auto lg:px-3' : 'h-11'}");
    expect(source).toContain("onMarkSoldOut(item.id)");
  });

  it("ItemFormFields: enviar arquivo e remover imagem têm 44px", () => {
    const source = read(ITEM_FORM_FIELDS);
    expect(source.match(/size="sm"\n\s+variant="(?:outline|ghost)"\n\s+className="h-11"/g)).toHaveLength(2);
    expect(source).toContain("Enviar arquivo");
    expect(source).toContain("Remover imagem");
  });

  it("MenuManagementPage: voltar, paginação e alternância de visão a 44px", () => {
    const source = read(MENU_MANAGEMENT);
    expect(source).not.toContain("inline-flex h-9 w-9");
    expect(source.match(/inline-flex h-11 w-11 items-center justify-center/g)).toHaveLength(2);
    expect(source.match(/size="sm"\n\s+className="h-11"/g)).toHaveLength(3);
    expect(source).toContain('className="mb-4 h-11"');
    expect(source).toContain('aria-label="Página anterior"');
    expect(source).toContain('aria-label="Próxima página"');
  });
});

describe("travas de fonte — destino de entrega e cliente (onda 8)", () => {
  it("DestinationPanel: campo de endereço e botão buscar saem de h-10 para 44px", () => {
    const source = read(DESTINATION_PANEL);
    expect(source).not.toContain('className="h-10 text-sm"');
    expect(source).not.toContain('className="h-10 rounded-xl px-4 text-sm"');
    expect(source).toContain('className="h-11 text-sm"');
    expect(source).toContain('className="h-11 rounded-xl px-4 text-sm"');
    expect(source).toContain('aria-label="Endereço de entrega"');
  });

  it("MyFavoritesPage: limpar tags sai de h-7 para 44px", () => {
    const source = read(MY_FAVORITES);
    expect(source).not.toContain('className="h-7 px-2 text-xs');
    expect(source).toContain('className="h-11 px-2 text-xs text-territory-brand');
    expect(source).toContain("setSelectedTags([])");
  });

  it("ProximityAlert: ativar localização sai de h-7 para 44px", () => {
    const source = read(PROXIMITY_ALERT);
    expect(source).not.toContain('className="h-7 gap-1 rounded-full');
    expect(source).toContain('className="h-11 gap-1 rounded-full px-2 text-[11px]"');
    expect(source).toContain("onActivateLocation");
  });
});

describe("travas de fonte — pizzaria (onda 8)", () => {
  it("PizzaAdminPanel: os 9 botões sm (config, adicionar ×4, editar ×4) têm 44px", () => {
    const source = read(PIZZA_ADMIN);
    expect(source.match(/size="sm"/g)).toHaveLength(9);
    expect(source.match(/<Button size="sm" className="h-11" onClick/g)).toHaveLength(4);
    expect(source.match(/size="sm" variant="outline" className="h-11"/g)).toHaveLength(1);
    expect(source.match(/variant="ghost" size="sm" className="h-11"/g)).toHaveLength(4);
  });

  it("PizzaBuilder: steppers de quantidade 44×44px", () => {
    const source = read(PIZZA_BUILDER);
    expect(source.match(/size="sm"\n\s+className="h-11 w-11"/g)).toHaveLength(2);
  });

  it("PizzaPredefinedBuilder: opções de borda/massa e steppers a 44px", () => {
    const source = read(PIZZA_PREDEFINED);
    expect(source).toContain('onClick={() => setEdgeId(null)}\n              size="sm"\n              className="h-11"');
    expect(source).toContain('onClick={() => setEdgeId(e.id)}\n                  size="sm"\n                  className="h-11"');
    expect(source).toContain('onClick={() => setDoughId(d.id)}\n                  size="sm"\n                  className="h-11"');
    expect(source.match(/size="sm"\n\s+className="h-11 w-11"/g)).toHaveLength(2);
  });
});
