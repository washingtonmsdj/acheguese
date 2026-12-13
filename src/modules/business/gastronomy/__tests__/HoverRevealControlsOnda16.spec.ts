import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const REVIEW_FORM = `${BASE}/components/ReviewForm.tsx`;
const GASTRONOMY_CARD = `${BASE}/components/GastronomyCard.tsx`;

const walkTsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walkTsx(full);
    return entry.name.endsWith(".tsx") && !full.includes("__tests__") ? [full] : [];
  });

/** Extrai os valores de className (string simples ou template literal). */
const classNamesOf = (source: string): string[] => {
  const values: string[] = [];
  for (const match of source.matchAll(/className="([^"]*)"/g)) values.push(match[1]);
  for (const match of source.matchAll(/className=\{`([^`]*)`\}/g)) values.push(match[1]);
  return values;
};

/**
 * Onda 16 — controles que só aparecem no hover: invisíveis pra teclado e toque.
 *
 * As ondas 5–15 fecharam tamanho (44px), nome acessível e `alt`. A onda 15
 * registrou o próximo defeito: o botão de remover foto do ReviewForm era
 * `opacity-0` até o `group-hover` — quem navega por teclado focava um botão
 * invisível (nenhum `focus-visible` revelava) e quem usa toque não tem hover
 * (o primeiro toque removeria a foto por um botão que nunca apareceu). E o
 * alvo tinha ~20px (`p-1` + ícone `h-3`), metade do mínimo de 44px.
 *
 * Auditoria do módulo inteiro (medida antes de mexer): só DOIS `opacity-0`
 * em todo o módulo —
 * 1. o botão de remover foto do ReviewForm (o defeito);
 * 2. o brilho decorativo do GastronomyCard ("Hover Glow": gradiente
 *    `pointer-events-none`, sem texto, sem interação) — não é controle,
 *    segue como está e fica travado aqui como ÚNICA exceção permitida.
 * Nenhum outro padrão de esconder controle (`invisible`, `group-hover:visible`,
 * `group-hover:block/flex/grid`, `peer-hover`) existe no módulo.
 *
 * Correção (raiz, sem mudar o desenho):
 * - O botão passa a ser SEMPRE visível: saem `opacity-0`,
 *   `group-hover:opacity-100` e o `transition-opacity` órfão; o `group` do
 *   contêiner da miniatura, que só existia pra esse hover, sai junto.
 * - Alvo de 44px pelo desenho da onda 12 (área invisível expandida, visual
 *   intacto): o selo visual segue com 20px (`p-1` + ícone `h-3`) e ganha
 *   `after:absolute after:-inset-3 after:rounded-full after:content-['']` —
 *   20 + 12 + 12 = 44px de área clicável; o pseudo-elemento é parte do
 *   botão, então o clique nele remove a foto.
 *
 * Desenhos recusados:
 * - Manter a revelação no hover somando `focus-visible:opacity-100`:
 *   resolve o teclado, mas o toque continua sem descobrir o botão.
 * - Aumentar o selo visual pra `h-11 w-11`: um círculo vermelho de 44px
 *   sobre uma miniatura de 80px desfigura o formulário; a onda 12 já
 *   decidiu essa classe com a área expandida invisível.
 */
describe("travas de fonte — controles que só aparecem no hover (onda 16)", () => {
  it("ReviewForm: remover foto é sempre visível, sem opacity-0 nem group-hover", () => {
    const form = read(REVIEW_FORM);
    expect(form).not.toContain("opacity-0");
    expect(form).not.toContain("group-hover");
    expect(form).not.toContain("transition-opacity");
    // O contêiner da miniatura perdeu o `group` órfão (só servia ao hover).
    expect(form).toContain('<div key={photo} className="relative">');
    expect(form).not.toContain('className="group relative"');
  });

  it("ReviewForm: o selo visual segue 20px, com área de toque de 44px (onda 12)", () => {
    const form = read(REVIEW_FORM);
    expect(form).toContain(
      "className=\"absolute -right-2 -top-2 rounded-full bg-destructive p-1 text-destructive-foreground after:absolute after:-inset-3 after:rounded-full after:content-['']\"",
    );
    expect(form).toContain('<X className="h-3 w-3" />');
    // O nome acessível do botão já existia e segue exato.
    expect(form).toContain("aria-label={`Remover foto ${index + 1}`}");
  });

  it("varredura do módulo: opacity-0 só no brilho decorativo do GastronomyCard", () => {
    const files = walkTsx(resolve(process.cwd(), BASE));
    expect(files.length).toBeGreaterThan(50);
    const decorative: string[] = [];
    const offenders: string[] = [];
    for (const file of files) {
      for (const className of classNamesOf(readFileSync(file, "utf8"))) {
        if (!className.includes("opacity-0")) continue;
        // Escondido até o hover só pode ser decorativo: sem interação
        // (pointer-events-none). Controle escondido é defeito.
        if (className.includes("pointer-events-none")) decorative.push(file);
        else offenders.push(`${file}: ${className}`);
      }
    }
    expect(offenders).toEqual([]);
    // A exceção decorativa é exatamente uma: o Hover Glow do GastronomyCard.
    expect(decorative).toEqual([resolve(process.cwd(), GASTRONOMY_CARD)]);
  });

  it("varredura do módulo: nenhum outro padrão de revelar controle no hover", () => {
    const files = walkTsx(resolve(process.cwd(), BASE));
    const offenders: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const pattern of [
        "group-hover:visible",
        "group-hover:block",
        "group-hover:flex",
        "group-hover:grid",
        "group-hover:inline-flex",
        "peer-hover:opacity-100",
      ]) {
        if (source.includes(pattern)) offenders.push(`${file}: ${pattern}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
