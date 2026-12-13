import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const AREA_CARD = `${BASE}/components/delivery/DeliveryAreaCard.tsx`;
const REVIEW_CARD = `${BASE}/components/ReviewCard.tsx`;
const FILTER_CONTROLS = `${BASE}/pages/landing/components/FilterControls.tsx`;
const LANDING_PAGE = `${BASE}/pages/GastronomyLandingPage.tsx`;
const CHECKOUT = `${BASE}/pages/GastronomyCheckoutSurface.tsx`;
const PREMIUM_PAGE = `${BASE}/pages/GastronomyPremiumDetailPage.tsx`;

const walkTsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walkTsx(full);
    return entry.name.endsWith(".tsx") && !full.includes("__tests__") ? [full] : [];
  });

/**
 * Onda 18 — estado de expansão não anunciado (aria-expanded) + 1 controle morto.
 *
 * As ondas 5–17 fecharam tamanho (44px), nome acessível, `alt`, teclado e
 * campos sem nome. Faltava o ESTADO dos gatilhos que expandem/recolhem
 * conteúdo: sem `aria-expanded`, o leitor de tela anuncia só "botão" — a
 * pessoa não sabe se a seção está aberta nem o que o clique vai fazer.
 *
 * Auditoria do módulo inteiro (medida antes de mexer): inventário de TODOS
 * os gatilhos que alternam um booleano de UI em `.tsx` de produção
 * (setters com negação direta ou funcional). São 10, em 5 arquivos, de duas
 * famílias:
 *
 * Família EXPANSÃO (o anúncio é `aria-expanded`):
 * 1. `GastronomyCheckoutSurface` — itens/pagamento/observações JÁ tinham
 *    `aria-expanded` (é o padrão do módulo, sem toque);
 * 2. `DeliveryAreaCard` (gestão) — "Ver bairros/Ocultar" alternava
 *    `isExpanded` SEM anunciar o estado. CORRIGIDO.
 * 3. `ReviewCard` (público) — "Ver mais/Ver menos" do comentário alternava
 *    `showFullComment` SEM anunciar o estado. CORRIGIDO.
 * 4. Landing — o estado `showAdvancedFilters` mora na `GastronomyLandingPage`,
 *    mas o gatilho mora no `FilterControls`, que nem recebia o estado:
 *    anunciava só o rótulo fixo "Abrir filtros avancados", mesmo com o
 *    painel aberto. CORRIGIDO (nova prop `filtersExpanded`).
 *
 * Família PRESSIONADO (o anúncio é `aria-pressed`, já correto, sem toque):
 * os 4 filtros de dieta da página premium (vegano/vegetariano/sem glúten/
 * sem lactose) — travados aqui pra família não regredir em silêncio.
 *
 * Controle MORTO achado na mesma varredura: o botão "Como funciona o
 * pagamento" da `PaymentSection` (checkout) tinha chevron de expansão e
 * NENHUM `onClick` — não expandia nada, não fazia nada. Virou disclosure
 * de verdade: estado próprio, `aria-expanded`, chevron que gira (mesmo
 * desenho dos demais disclosures do arquivo) e um parágrafo com os fatos
 * que a própria tela já declara (pagamento direto com a loja; a loja
 * confirma a forma ao receber o pedido; troco no dinheiro). Nenhum dado
 * novo inventado.
 *
 * Auditados e SEM toque, com motivo:
 * - `PizzaPredefinedBuilder`: o chevron é de `DropdownMenuTrigger` (Radix
 *   anuncia `aria-expanded`/`aria-haspopup` sozinho);
 * - Página premium, botão de ordenação: não expande — CICLA o valor e o
 *   próprio rótulo anuncia o valor atual ("Ordenar: Menor preço");
 * - `GastronomyDeliveryDestinationPanel` "Alterar/Fechar": TROCA de visão
 *   (o gatilho sai do DOM e o editor tem o próprio fechar) — não é expansão
 *   inline sob gatilho persistente;
 * - Checkout, "Se não houver entregador disponível": AÇÃO (troca a etapa
 *   do fluxo), não expansão — o chevron é decorativo;
 * - `OrderTrackingSurface`: os painéis usam `<details>` nativo (anúncio do
 *   navegador) e o chevron do `DesktopItemsPanel` é enfeite de cabeçalho
 *   NÃO interativo — `expanded` ali é prop dirigida pelo estado do pedido,
 *   não há gatilho; superfície da lane de clientes, fora desta onda.
 */
describe("travas de fonte — estado de expansão dos gatilhos (onda 18)", () => {
  it("DeliveryAreaCard: 'Ver bairros/Ocultar' anuncia o estado com aria-expanded", () => {
    const card = read(AREA_CARD);
    expect(card).toContain(
      "aria-expanded={isExpanded}\n              onClick={() => setIsExpanded(!isExpanded)}",
    );
  });

  it("ReviewCard: 'Ver mais/Ver menos' anuncia o estado com aria-expanded", () => {
    const card = read(REVIEW_CARD);
    expect(card).toContain(
      "aria-expanded={showFullComment}\n              onClick={() => setShowFullComment(!showFullComment)}",
    );
  });

  it("FilterControls: recebe o estado e anuncia expansão + rótulo dinâmico", () => {
    const controls = read(FILTER_CONTROLS);
    expect(controls).toContain("filtersExpanded: boolean;");
    expect(controls).toContain("aria-expanded={filtersExpanded}");
    expect(controls).toContain(
      'aria-label={filtersExpanded ? "Fechar filtros avancados" : "Abrir filtros avancados"}',
    );
    // O rótulo fixo antigo (dizia "Abrir" mesmo com o painel aberto) saiu.
    expect(controls).not.toContain('aria-label="Abrir filtros avancados"');
    // A landing é a dona do estado e o repassa ao gatilho.
    expect(read(LANDING_PAGE)).toContain("filtersExpanded={showAdvancedFilters}");
  });

  it("Checkout: 'Como funciona o pagamento' virou disclosure de verdade", () => {
    const checkout = read(CHECKOUT);
    expect(checkout).toContain(
      "const [paymentHelpExpanded, setPaymentHelpExpanded] = useState(false);",
    );
    expect(checkout).toContain("aria-expanded={paymentHelpExpanded}");
    expect(checkout).toContain(
      "onClick={() => setPaymentHelpExpanded((current) => !current)}",
    );
    expect(checkout).toContain('paymentHelpExpanded && "rotate-180"');
    // A explicação usa só fatos que a própria tela já declara.
    expect(checkout).toContain(
      "O pagamento é feito direto com a loja, sem cobrança online nesta",
    );
    expect(checkout).toContain("{paymentHelpExpanded ? (");
  });

  it("Checkout: os 4 disclosures do arquivo anunciam o estado (3 antigos + o novo)", () => {
    const checkout = read(CHECKOUT);
    const matches = checkout.match(/aria-expanded=\{/g) ?? [];
    expect(matches).toHaveLength(4);
    expect(checkout).toContain("aria-expanded={expanded}");
    expect(checkout).toContain("aria-expanded={paymentExpanded}");
    expect(checkout).toContain("aria-expanded={notesExpanded}");
  });

  it("varredura do módulo: todo gatilho que alterna booleano está no inventário auditado", () => {
    const files = walkTsx(resolve(process.cwd(), BASE));
    expect(files.length).toBeGreaterThan(50);
    // Alternância de booleano de UI: negação direta setX(!estado) ou
    // funcional setX((atual) => !atual). Qualquer gatilho novo fora do
    // inventário quebra aqui e exige classificar a família (expansão →
    // aria-expanded; pressionado → aria-pressed) antes de entrar.
    const inventory = new Map<string, number>();
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const direct = source.match(/set[A-Z]\w*\(![a-zA-Z]/g) ?? [];
      const functional = source.match(/set[A-Z]\w*\(\(\w+\) => !\w+\)/g) ?? [];
      const total = direct.length + functional.length;
      if (total > 0) inventory.set(file, total);
    }
    const byName = new Map(
      [...inventory.entries()].map(([file, count]) => [
        file.replace(`${resolve(process.cwd(), BASE)}/`, ""),
        count,
      ]),
    );
    expect(byName).toEqual(
      new Map([
        ["components/ReviewCard.tsx", 1],
        ["components/delivery/DeliveryAreaCard.tsx", 1],
        ["pages/GastronomyCheckoutSurface.tsx", 4],
        ["pages/GastronomyLandingPage.tsx", 1],
        ["pages/GastronomyPremiumDetailPage.tsx", 4],
      ]),
    );
  });

  it("família pressionado: os 4 filtros de dieta da premium seguem com aria-pressed", () => {
    const premium = read(PREMIUM_PAGE);
    for (const state of ["veganOnly", "vegetarianOnly", "glutenFreeOnly", "lactoseFreeOnly"]) {
      expect(premium).toContain(`aria-pressed={${state}}`);
    }
  });
});
