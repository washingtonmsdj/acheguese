import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const AREA_CARD = `${BASE}/components/delivery/DeliveryAreaCard.tsx`;
const NEIGHBORHOODS = `${BASE}/components/delivery/NeighborhoodManager.tsx`;
const EXCEPTIONS = `${BASE}/components/hours/ExceptionsManager.tsx`;
const CATEGORY_LIST = `${BASE}/components/menu/CategoryList.tsx`;
const SETUP_PAGE = `${BASE}/pages/GastronomySetupPage.tsx`;
const PREDEFINED_BUILDER = `${BASE}/niches/pizzaria/components/PizzaPredefinedBuilder.tsx`;
const PREMIUM_DETAIL = `${BASE}/pages/GastronomyPremiumDetailPage.tsx`;
const SHARE_DIALOG = `${BASE}/components/GastronomyShareDialog.tsx`;
const REVIEW_CARD = `${BASE}/components/ReviewCard.tsx`;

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

type IconOnlyButton = { file: string; line: number };

/**
 * Varredura de botões só-ícone sem nome acessível: um botão conta como
 * nomeado se a tag de abertura tem aria-label/aria-labelledby/title, ou se
 * o conteúdo tem texto visível — texto puro, literal em expressão, ou
 * expressão que resolve pra rótulo (`.name`, `.label`, `Label(...)` ou
 * identificador puro tipo `{label}`). Número cru (ex.: `{review.helpful_count}`)
 * NÃO é nome: leitor de tela anunciaria só o número.
 */
const findUnnamedIconOnlyButtons = (file: string, source: string): IconOnlyButton[] => {
  const found: IconOnlyButton[] = [];
  const openRe = /<(Button|button)(?=[\s>])/g;
  let match: RegExpExecArray | null;
  while ((match = openRe.exec(source)) !== null) {
    const tagName = match[1];
    const open = parseOpenTag(source, match.index);
    if (!open) continue;
    let inner = "";
    if (!open.tag.trimEnd().endsWith("/>")) {
      const closeRe = new RegExp(`</?${tagName}(?=[\\s>])`, "g");
      closeRe.lastIndex = open.end;
      let depth = 1;
      let closeMatch: RegExpExecArray | null;
      let closed = false;
      while ((closeMatch = closeRe.exec(source)) !== null) {
        if (source[closeMatch.index + 1] === "/") {
          depth -= 1;
          if (depth === 0) {
            inner = source.slice(open.end, closeMatch.index);
            closed = true;
            break;
          }
        } else {
          const nested = parseOpenTag(source, closeMatch.index);
          if (nested && !nested.tag.trimEnd().endsWith("/>")) depth += 1;
        }
      }
      if (!closed) continue;
    }
    const named =
      open.tag.includes("aria-label") ||
      open.tag.includes("aria-labelledby") ||
      open.tag.includes("title=");
    if (named) continue;
    const withoutTags = inner.replace(/<[^>]+>/g, " ");
    const plainText = withoutTags.replace(/\{[^}]*\}/g, " ").trim();
    const literals = [...inner.matchAll(/\{[^}]*?['"`]([^'"`]{2,})['"`]/g)].map((m) => m[1]);
    const expressions = [...inner.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1].trim());
    const expressionText = expressions.some(
      (expr) =>
        expr.endsWith(".name") ||
        expr.endsWith(".label") ||
        expr.includes("Label(") ||
        /^[A-Za-z_$][\w$]*$/.test(expr),
    );
    if (!plainText && literals.length === 0 && !expressionText) {
      found.push({ file, line: source.slice(0, match.index).split("\n").length });
    }
  }
  return found;
};

/**
 * Onda 14 — controles sem nome acessível (a classe do defeito real da
 * onda 13, agora no módulo inteiro).
 *
 * As ondas 5–12 fecharam o TAMANHO dos alvos; a onda 13 achou o primeiro
 * defeito de NOME (slider sem <label> ligado). Esta onda varreu o módulo
 * inteiro pela mesma classe e achou 20 botões só-ícone sem nenhum nome
 * acessível — tinham os 44px das ondas anteriores, mas o leitor de tela
 * anunciava só "botão":
 *
 * GESTÃO (11):
 * - DeliveryAreaCard: editar/excluir área (a área tem nome no escopo).
 * - NeighborhoodManager: fechar o painel, excluir bairro, fechar o
 *   formulário de adicionar bairro.
 * - ExceptionsManager: excluir exceção (nome = a data formatada da linha)
 *   e fechar o formulário de nova exceção.
 * - CategoryList: editar/excluir categoria.
 * - GastronomySetupPage: botão voltar cru (<button> sem aria-label e sem
 *   alvo de 44px — ~20px; ganhou os dois) e os 2 <Label> dos selects de
 *   culinária/faixa de preço sem htmlFor (SelectTrigger sem id) — mesmo
 *   defeito dos sliders da onda 13.
 *
 * PIZZARIA (3): remover sabor adicional e steppers de quantidade dos
 * extras no PizzaPredefinedBuilder (os steppers do PizzaBuilder e do
 * MenuItemDetailDrawer já tinham aria-label — precedente do módulo).
 *
 * PÚBLICO (6):
 * - GastronomyPremiumDetailPage: voltar, favoritar (nome dinâmico +
 *   aria-pressed, precedente do GastronomyCard) e compartilhar — o hero
 *   do detalhe comum (GastronomyDetailHeroSection) já nomeava os 3.
 * - GastronomyShareDialog: copiar link.
 * - ReviewCard: gatilho do menu de ações e os votos útil/não útil (o
 *   conteúdo era ícone + número cru — "3" não é nome; ganharam aria-label
 *   + aria-pressed).
 *
 * Auditado e LIMPO (sem toque): ItemCard, GastronomyCard, steppers do
 * MenuItemDetailDrawer e do carrinho premium, OrderTrackingCard,
 * OrderDetailsPage, CheckoutSections (remoção nomeada; modos de
 * atendimento com texto via fulfillmentModeLabel) e as superfícies da
 * lane de clientes (GastronomyCheckoutSurface/OrderTrackingSurface —
 * os candidatos da varredura eram texto via expressão: {label},
 * {primaryActionLabel}).
 *
 * Declarado fora de propósito: o <Label> "Modelo de entrega" do setup é
 * título de um texto estático (não há controle); o <Label> do dia da
 * semana no BusinessHoursForm é título do grupo (os inputs de horário
 * têm htmlFor próprio); "Sua avaliação"/"Adicionar fotos" do ReviewForm
 * são títulos de grupo cujos controles já têm nome próprio (estrelas com
 * aria-label, input de arquivo com aria-label).
 */
describe("travas de fonte — nomes acessíveis dos controles (onda 14)", () => {
  it("gestão: áreas, bairros, exceções e categorias nomeiam editar/excluir/fechar", () => {
    const area = read(AREA_CARD);
    expect(area).toContain("aria-label={`Editar área ${area.name}`}");
    expect(area).toContain("aria-label={`Excluir área ${area.name}`}");

    const neighborhoods = read(NEIGHBORHOODS);
    expect(neighborhoods).toContain('aria-label="Fechar"');
    expect(neighborhoods).toContain("aria-label={`Excluir bairro ${n.neighborhood_name}`}");
    expect(neighborhoods).toContain('aria-label="Fechar formulário"');

    const exceptions = read(EXCEPTIONS);
    expect(exceptions).toContain("aria-label={`Excluir exceção de ${format(parseISO(exception.date)");
    expect(exceptions).toContain('aria-label="Fechar formulário"');

    const categories = read(CATEGORY_LIST);
    expect(categories).toContain("aria-label={`Editar categoria ${category.name}`}");
    expect(categories).toContain("aria-label={`Excluir categoria ${category.name}`}");
  });

  it("setup: voltar tem nome e alvo de 44px; selects têm Label ligado por htmlFor/id", () => {
    const setup = read(SETUP_PAGE);
    expect(setup).toContain('aria-label="Voltar"');
    expect(setup).toContain("flex h-11 w-11 items-center justify-center rounded-full");
    expect(setup).toContain('<Label htmlFor="gastronomy-setup-cuisine">');
    // onda 22: o SelectTrigger virou multi-linha ao ganhar aria-invalid/
    // aria-describedby do erro de validação — a intenção (id ligado ao
    // Label) segue a mesma
    expect(setup).toContain('id="gastronomy-setup-cuisine"');
    expect(setup).toContain('<Label htmlFor="gastronomy-setup-price-range">');
    expect(setup).toContain('<SelectTrigger id="gastronomy-setup-price-range"');
    // Os únicos <Label> sem htmlFor que restam são títulos sem controle:
    // "Modelo de entrega" (texto estático) — declarado no cabeçalho.
    const unlinked = setup.match(/<Label>/g) ?? [];
    expect(unlinked.length).toBe(1);
    expect(setup).toContain("<Label>Modelo de entrega</Label>");
  });

  it("pizzaria: remover sabor e steppers dos extras têm nome com o item", () => {
    const builder = read(PREDEFINED_BUILDER);
    expect(builder).toContain("aria-label={`Remover sabor adicional ${index + 1}`}");
    expect(builder).toContain("aria-label={`Diminuir quantidade de ${extra.name}`}");
    expect(builder).toContain("aria-label={`Aumentar quantidade de ${extra.name}`}");
  });

  it("público: hero premium, compartilhar e avaliações nomeiam os botões só-ícone", () => {
    const premium = read(PREMIUM_DETAIL);
    expect(premium).toContain('aria-label="Voltar"');
    expect(premium).toContain(
      "aria-label={isFavorited ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}",
    );
    expect(premium).toContain("aria-pressed={isFavorited}");
    expect(premium).toContain('aria-label="Compartilhar"');

    const share = read(SHARE_DIALOG);
    expect(share).toContain('aria-label="Copiar link"');

    const review = read(REVIEW_CARD);
    expect(review).toContain('aria-label="Ações da avaliação"');
    expect(review).toContain('aria-label="Marcar avaliação como útil"');
    expect(review).toContain("aria-pressed={userVote === true}");
    expect(review).toContain('aria-label="Marcar avaliação como não útil"');
    expect(review).toContain("aria-pressed={userVote === false}");
  });

  it("varredura do módulo: nenhum botão só-ícone sem nome acessível", () => {
    const files = walkTsx(resolve(process.cwd(), BASE));
    expect(files.length).toBeGreaterThan(50);
    const offenders = files.flatMap((file) =>
      findUnnamedIconOnlyButtons(file, readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
