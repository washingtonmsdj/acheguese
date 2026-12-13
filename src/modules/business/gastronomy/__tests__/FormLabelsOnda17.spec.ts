import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const CHECKOUT_SURFACE = `${BASE}/pages/GastronomyCheckoutSurface.tsx`;
const DRAWER = `${BASE}/components/MenuItemDetailDrawer.tsx`;
const FAVORITES = `${BASE}/pages/MyFavoritesPage.tsx`;
const SEARCH_BAR = `${BASE}/pages/landing/components/SearchBar.tsx`;
const SHARE_DIALOG = `${BASE}/components/GastronomyShareDialog.tsx`;
const PREMIUM = `${BASE}/pages/GastronomyPremiumDetailPage.tsx`;
const PIZZA_BUILDER = `${BASE}/niches/pizzaria/components/PizzaBuilder.tsx`;
const MENU_MANAGEMENT = `${BASE}/pages/MenuManagementPage.tsx`;

const walkTsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walkTsx(full);
    return entry.name.endsWith(".tsx") && !full.includes("__tests__") ? [full] : [];
  });

/** Lê a tag de abertura a partir de "<", respeitando aspas e chaves. */
const parseOpenTag = (source: string, start: number): { tag: string; end: number } | null => {
  let depth = 0;
  let quote: string | null = null;
  for (let j = start; j < source.length; j += 1) {
    const c = source[j];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === "`") {
      quote = c;
    } else if (c === "{") {
      depth += 1;
    } else if (c === "}") {
      depth -= 1;
    } else if (c === ">" && depth === 0) {
      return { tag: source.slice(start, j + 1), end: j + 1 };
    }
  }
  return null;
};

const findOpenTags = (source: string, tagName: string): string[] => {
  const tags: string[] = [];
  const openRe = new RegExp(`<${tagName}(?=[\\s/>])`, "g");
  let match: RegExpExecArray | null;
  while ((match = openRe.exec(source)) !== null) {
    const open = parseOpenTag(source, match.index);
    if (open) tags.push(open.tag);
  }
  return tags;
};

const CONTROL_TAGS = ["Input", "Textarea", "SelectTrigger", "input", "textarea", "select"] as const;

/**
 * Um controle tem nome acessível quando declara aria-label/aria-labelledby,
 * tem id (ligado a um <Label htmlFor> ou <label htmlFor>), ou recebe as props
 * do react-hook-form via {...field} dentro de um FormItem com FormLabel
 * (o FormLabel do design system liga o htmlFor pelo contexto do FormItem).
 */
const hasAccessibleName = (tag: string): boolean =>
  /\baria-label\s*=/.test(tag) ||
  /\baria-labelledby\s*=/.test(tag) ||
  /\bid\s*=/.test(tag) ||
  /\{\.\.\.field\}/.test(tag);

/**
 * Exceções auditadas uma a uma (nome por construção, sem atributo no tag):
 * - CheckoutSurface: o <input> nativo de troco é filho de um <label>
 *   ("Troco para (opcional)") — associação implícita válida.
 * - ItemFormFields: o <input type="file"> é `hidden` (display:none, fora da
 *   árvore de acessibilidade) e é disparado por um botão nomeado ao lado,
 *   dentro de um FormItem com FormLabel "Imagem do item"; e 4 <Input> +
 *   1 <SelectTrigger> sem {...field} estão dentro de <FormControl>, que
 *   injeta o id do FormItem no filho (mecanismo do design system) — o
 *   FormLabel irmão nomeia todos. Contagens exatas: mudar exige reauditar.
 */
const AUDITED_EXCEPTIONS: Record<string, Partial<Record<string, number>>> = {
  [CHECKOUT_SURFACE]: { input: 1 },
  [`${BASE}/components/menu/ItemFormFields.tsx`]: { input: 1, Input: 4, SelectTrigger: 1 },
};

/**
 * Onda 17 — campos de formulário sem nome acessível (checkout e superfícies
 * do cliente; gestão/pizzaria/setup já varridos nas ondas 13–14):
 * placeholder NÃO é nome acessível — some ao digitar e leitores de tela o
 * ignoram. Oito campos só tinham placeholder (ou nada):
 * - As duas caixas de "Observações do pedido" do checkout (celular e desktop);
 * - A caixa de observações do drawer do item;
 * - As buscas de favoritos, da landing (SearchBar), da página premium e de
 *   sabores da pizzaria do cliente;
 * - O campo de link somente-leitura do diálogo de compartilhar;
 * - Resíduo de gestão achado na mesma varredura: busca e os dois
 *   SelectTrigger (categoria/status) da gestão de cardápio e o
 *   SelectTrigger "Ajuste da imagem" do ItemFormFields (os demais campos
 *   desse arquivo são nomeados pelo FormControl/FormLabel).
 * Todos ganharam aria-label em PT, sem mudar layout nem comportamento.
 * Auditados e corretos sem toque: CheckoutSections (htmlFor em todos),
 * AdvancedFiltersPanel (label htmlFor), GastronomyDetailMenuSection
 * (aria-label + label sr-only), DeliveryDestinationPanel (aria-label),
 * FilterControls (aria-label), os formulários com FormField/FormLabel
 * (ItemForm, CategoryForm, ItemFormMetadataFields — ligação por contexto)
 * e os rótulos de GRUPO sem campo próprio ("Sua avaliação"/"Adicionar fotos"
 * do ReviewForm — estrelas e input de arquivo já nomeados; "Modelo de
 * entrega" do setup e os dias do BusinessHoursForm — títulos de seção,
 * campos internos com rótulo próprio).
 */
describe("gastronomia onda17 — campos de formulário com nome acessível", () => {
  it("checkout: as duas caixas de observações do pedido têm nome", () => {
    const source = read(CHECKOUT_SURFACE);
    const notes = findOpenTags(source, "Textarea").filter((tag) => tag.includes("Algo que a loja precisa saber?"));
    expect(notes).toHaveLength(2);
    for (const tag of notes) {
      expect(tag).toContain('aria-label="Observações do pedido (opcional)"');
    }
  });

  it("drawer do item: observações têm nome", () => {
    const tags = findOpenTags(read(DRAWER), "Textarea");
    expect(tags).toHaveLength(1);
    expect(tags[0]).toContain('aria-label="Observações (opcional)"');
  });

  it("buscas do cliente têm nome (favoritos, landing, premium, pizzaria)", () => {
    const favorites = findOpenTags(read(FAVORITES), "Input").find((tag) => tag.includes("Buscar nos favoritos..."));
    expect(favorites).toContain('aria-label="Buscar nos favoritos"');

    const searchBar = findOpenTags(read(SEARCH_BAR), "Input");
    expect(searchBar).toHaveLength(1);
    expect(searchBar[0]).toContain("aria-label={placeholder}");

    const premium = findOpenTags(read(PREMIUM), "Input").find((tag) => tag.includes("Buscar pratos, bebidas e combos"));
    expect(premium).toContain('aria-label="Buscar no cardápio"');

    const builder = findOpenTags(read(PIZZA_BUILDER), "Input").find((tag) => tag.includes("Buscar sabor..."));
    expect(builder).toContain('aria-label="Buscar sabor"');
  });

  it("diálogo de compartilhar: o campo do link tem nome", () => {
    const tags = findOpenTags(read(SHARE_DIALOG), "Input").filter((tag) => tag.includes("businessUrl"));
    expect(tags).toHaveLength(1);
    expect(tags[0]).toContain('aria-label="Link para compartilhar"');
  });

  it("gestão de cardápio: busca e filtros têm nome", () => {
    const source = read(MENU_MANAGEMENT);
    const search = findOpenTags(source, "Input").find((tag) => tag.includes("Buscar itens..."));
    expect(search).toContain('aria-label="Buscar itens"');
    // O campo tinha className duplicado na base (h-11 e pl-10 em props
    // repetidas — a última vencia e o h-11 se perdia em runtime): fundido.
    expect(search).toContain('className="h-11 pl-10"');
    expect(search.match(/className/g)).toHaveLength(1);
    const triggers = findOpenTags(source, "SelectTrigger");
    expect(triggers).toHaveLength(2);
    expect(triggers[0]).toContain('aria-label="Filtrar por categoria"');
    expect(triggers[1]).toContain('aria-label="Filtrar por status"');
  });

  it("ItemFormFields: o select de ajuste da imagem tem nome", () => {
    const triggers = findOpenTags(read(`${BASE}/components/menu/ItemFormFields.tsx`), "SelectTrigger");
    const fit = triggers.find((tag) => tag.includes('aria-label="Ajuste da imagem"'));
    expect(fit).toBeDefined();
  });

  it("varredura: nenhum controle do módulo sem nome acessível fora das exceções auditadas", () => {
    const offenders: string[] = [];
    for (const file of walkTsx(resolve(process.cwd(), BASE))) {
      const rel = file.slice(resolve(process.cwd()).length + 1);
      const source = readFileSync(file, "utf8");
      for (const tagName of CONTROL_TAGS) {
        const allowed = AUDITED_EXCEPTIONS[rel]?.[tagName] ?? 0;
        let seen = 0;
        for (const tag of findOpenTags(source, tagName)) {
          if (hasAccessibleName(tag)) continue;
          seen += 1;
          if (seen > allowed) offenders.push(`${rel}: <${tagName}> ${tag.slice(0, 80)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
