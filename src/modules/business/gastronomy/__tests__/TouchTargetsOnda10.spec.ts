import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const CATEGORY_FORM = `${BASE}/components/menu/CategoryForm.tsx`;
const ITEM_FORM = `${BASE}/components/menu/ItemForm.tsx`;
const ITEM_FORM_FIELDS = `${BASE}/components/menu/ItemFormFields.tsx`;
const ITEM_FORM_METADATA = `${BASE}/components/menu/ItemFormMetadataFields.tsx`;
const DELIVERY_AREA_FORM = `${BASE}/components/delivery/DeliveryAreaForm.tsx`;
const NEIGHBORHOOD_MANAGER = `${BASE}/components/delivery/NeighborhoodManager.tsx`;
const HOURS_FORM = `${BASE}/components/hours/BusinessHoursForm.tsx`;
const EXCEPTIONS_MANAGER = `${BASE}/components/hours/ExceptionsManager.tsx`;
const OPERATION_CONFIG_FORM = `${BASE}/components/hours/OperationConfigForm.tsx`;
const MENU_MANAGEMENT = `${BASE}/pages/MenuManagementPage.tsx`;
const SETUP_PAGE = `${BASE}/pages/GastronomySetupPage.tsx`;
const ORDERS_PAGE = `${BASE}/pages/OrdersPage.tsx`;
const ORDER_OPERATIONS = `${BASE}/components/orders/OrderOperationsPanel.tsx`;
const PIZZA_ADMIN = `${BASE}/niches/pizzaria/components/PizzaAdminPanel.tsx`;

/**
 * Onda 10 — campos de formulário de gestão a 44px.
 *
 * Causa raiz auditada: a regra global de 44px (accessibility-core.css) só
 * cobre `button` e `input[type=button|submit|reset]` — NÃO cobre campos de
 * texto/seleção. O padrão do design system é `h-10` (40px) em Input e
 * SelectTrigger, então todo campo de gestão sem override explícito nascia
 * com 40px. A correção é o override `h-11` por ponto de uso, como nas
 * ondas 5–9; subir o padrão do design system é decisão de integração.
 */
const fieldTags = (source: string) =>
  [...source.matchAll(/<(Input|SelectTrigger)\b[^>]*?>/gs)].map((m) => m[0]);

const GESTAO_FILES: Array<[string, string, number]> = [
  ["CategoryForm", CATEGORY_FORM, 1],
  ["ItemForm", ITEM_FORM, 1],
  ["ItemFormFields", ITEM_FORM_FIELDS, 12],
  ["ItemFormMetadataFields", ITEM_FORM_METADATA, 3],
  ["DeliveryAreaForm", DELIVERY_AREA_FORM, 4],
  ["NeighborhoodManager", NEIGHBORHOOD_MANAGER, 6],
  ["BusinessHoursForm", HOURS_FORM, 2],
  ["ExceptionsManager", EXCEPTIONS_MANAGER, 3],
  ["OperationConfigForm", OPERATION_CONFIG_FORM, 3],
  ["MenuManagementPage", MENU_MANAGEMENT, 3],
  ["GastronomySetupPage", SETUP_PAGE, 2],
  ["OrdersPage", ORDERS_PAGE, 3],
  ["OrderOperationsPanel", ORDER_OPERATIONS, 1],
  ["PizzaAdminPanel", PIZZA_ADMIN, 11],
];

describe("travas de fonte — campos de gestão a 44px (onda 10)", () => {
  it.each(GESTAO_FILES)(
    "%s: todo Input/SelectTrigger tem h-11 (contagem exata)",
    (_name, path, expectedCount) => {
      const tags = fieldTags(read(path));
      expect(tags).toHaveLength(expectedCount);
      for (const tag of tags) {
        expect(tag).toContain("h-11");
      }
    },
  );

  it("ItemFormFields: SelectTrigger de categoria e o de ajuste de imagem a 44px", () => {
    const source = read(ITEM_FORM_FIELDS);
    // Onda 17: o de ajuste de imagem ganhou aria-label — segue h-11, com nome.
    expect(source.match(/<SelectTrigger className="h-11">/g)).toHaveLength(1);
    expect(source).toContain('<SelectTrigger className="h-11" aria-label="Ajuste da imagem">');
    // input de arquivo é hidden por desenho: quem recebe o toque é o botão
    // de 44px ao lado (ondas 7/8), não o campo em si.
    expect(source).toContain('className="hidden"');
  });

  it("OrdersPage: busca mantém o recuo do ícone e filtros ganham 44px", () => {
    const source = read(ORDERS_PAGE);
    expect(source).toContain('className="h-11 pl-9"');
    expect(source.match(/<SelectTrigger className="h-11 w-full sm:max-w-xs"/g)).toHaveLength(2);
  });

  it("MenuManagementPage: filtros mantêm as larguras e ganham 44px", () => {
    const source = read(MENU_MANAGEMENT);
    // Onda 17: os dois ganharam aria-label — seguem h-11 com as larguras.
    expect(source).toContain('<SelectTrigger className="h-11 w-full sm:w-[200px]" aria-label="Filtrar por categoria">');
    expect(source).toContain('<SelectTrigger className="h-11 w-full sm:w-[180px]" aria-label="Filtrar por status">');
  });

  it("PizzaAdminPanel: select nativo da regra de preço a 44px", () => {
    const source = read(PIZZA_ADMIN);
    expect(source).toContain(
      'className="h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"',
    );
    expect(source).not.toContain(
      'className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"',
    );
  });

  it("OrderOperationsPanel: motivo do cancelamento a 44px sem perder id/aria", () => {
    const source = read(ORDER_OPERATIONS);
    expect(source).toContain('id="order-cancel-reason-code"');
    expect(source).toContain('aria-label="Selecionar motivo estruturado do cancelamento"');
    expect(source).toContain('className="h-11"');
  });
});
