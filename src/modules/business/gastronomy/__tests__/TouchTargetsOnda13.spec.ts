import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const ITEM_FIELDS = `${BASE}/components/menu/ItemFormFields.tsx`;
const CHECKOUT_SURFACE = `${BASE}/pages/GastronomyCheckoutSurface.tsx`;
const REVIEW_FORM = `${BASE}/components/ReviewForm.tsx`;
const RADIO_DS = "src/shared/components/ui/radio-group.tsx";
const SLIDER_DS = "src/shared/components/ui/slider.tsx";

const walkTsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walkTsx(full);
    return entry.name.endsWith(".tsx") && !full.includes("__tests__") ? [full] : [];
  });

/**
 * Onda 13 — RadioGroup e Slider na gestão: medição antes de mexer.
 *
 * RADIOGROUP — classe vazia na gestão (declarada e travada):
 * - Nenhum <RadioGroup>/<RadioGroupItem> do design system, nenhum radio
 *   nativo (type="radio") e nenhum role="radio" nas superfícies de gestão
 *   do módulo. As escolhas de valor único da gestão são Select (fit da
 *   imagem, regra de preço) ou Switch — sem padrão rádio escondido.
 * - Os únicos role="radio" do módulo são do checkout (superfície da lane de
 *   clientes, fora do escopo desta onda): ChoiceButton já é min-h-11; o
 *   ModeButton segue min-h-10 (40px) — registrado no relatório da onda 13
 *   como candidato da lane de clientes, sem travar o defeito aqui.
 *   ATUALIZAÇÃO (onda 20): as estrelas do ReviewForm viraram
 *   role="radio" (radiogroup da avaliação, alvo de 44px desde a onda 6)
 *   — o inventário exato abaixo passa a ter 2 arquivos; a intenção da
 *   trava (nenhum role="radio" novo sem revisão do desenho de toque)
 *   segue valendo.
 * - O RadioGroupItem do design system é h-4 w-4 (16px): se um RadioGroup
 *   entrar na gestão, esta spec quebra e o desenho (linha do rótulo como
 *   alvo de 44px) precisa ser aplicado. Mexer no design system na raiz é
 *   decisão de integração (precedente das ondas 7/12).
 *
 * SLIDER — 2 controles reais na gestão, os dois no ajuste de foco da
 * imagem do item (ItemFormFields): <Input type="range"> nativo.
 * - Alvo de toque: a caixa do input é o alvo (clique/arrasto em qualquer
 *   ponto da caixa move o controle). A onda 10 deu h-11 aos dois — e o
 *   cn (tailwind-merge) faz o h-11 vencer o h-10 do design system.
 *   Travado aqui: os dois seguem h-11 e o Input do design system segue
 *   h-10 (raiz intocada).
 * - Defeito real corrigido nesta onda: os <label> eram irmãos soltos —
 *   sem htmlFor, e os inputs sem id. O slider não tinha nome acessível
 *   (leitor de tela anunciava um controle sem nome) e clicar no rótulo
 *   não focava o controle. Correção: useId + htmlFor/id nos dois pares.
 * - O Slider do design system (Radix, thumb h-5 w-5) não é usado no
 *   módulo; se for adotado na gestão, esta spec quebra e o desenho de
 *   área de toque precisa ser aplicado antes.
 */
describe("travas de fonte — RadioGroup/Slider da gestão (onda 13)", () => {
  it("RadioGroup não existe no módulo de gastronomia (classe vazia declarada e travada)", () => {
    const files = walkTsx(resolve(process.cwd(), BASE));
    expect(files.length).toBeGreaterThan(50);
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toContain("<RadioGroup");
      expect(source, file).not.toContain("RadioGroupItem");
      expect(source, file).not.toContain('type="radio"');
      expect(source, file).not.toContain("ui/radio-group");
      expect(source, file).not.toContain("ui/slider");
      expect(source, file).not.toContain("<Slider");
    }
  });

  it("role=\"radio\" do módulo: os 2 do checkout + as estrelas do ReviewForm (onda 20)", () => {
    const files = walkTsx(resolve(process.cwd(), BASE));
    const withRadio = files.filter((file) =>
      readFileSync(file, "utf8").includes('role="radio"'),
    );
    // Onda 20: o ReviewForm virou radiogroup — inventário exato agora
    // tem 2 arquivos (a intenção da trava segue: nenhum role="radio"
    // novo sem revisão do desenho de toque).
    expect(withRadio).toHaveLength(2);
    expect(
      withRadio.some((file) => file.endsWith("GastronomyCheckoutSurface.tsx")),
    ).toBe(true);
    expect(
      withRadio.some((file) => file.endsWith("components/ReviewForm.tsx")),
    ).toBe(true);
    const checkout = read(CHECKOUT_SURFACE);
    expect([...checkout.matchAll(/role="radio"/g)]).toHaveLength(2);
    // ChoiceButton (o rádio principal do checkout) já tem alvo de 44px.
    expect(checkout).toContain("min-h-11 w-full");
    // As estrelas do ReviewForm já têm alvo de 44px (onda 6).
    const reviewForm = read(REVIEW_FORM);
    expect([...reviewForm.matchAll(/role="radio"/g)]).toHaveLength(1);
    expect(reviewForm).toContain('role="radiogroup"');
  });

  it("o RadioGroupItem do design system segue 16px (adoção na gestão exigiria o desenho de 44px)", () => {
    const ds = read(RADIO_DS);
    expect(ds).toContain("h-4 w-4");
    const sliderDs = read(SLIDER_DS);
    expect(sliderDs).toContain("h-5 w-5");
  });

  it("os 2 sliders de foco da imagem são os únicos type=\"range\" do módulo e têm caixa de 44px", () => {
    const files = walkTsx(resolve(process.cwd(), BASE));
    let total = 0;
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      total += [...source.matchAll(/type="range"/g)].length;
    }
    expect(total).toBe(2);

    const source = read(ITEM_FIELDS);
    const rangeTags = [...source.matchAll(/<Input\b[\s\S]*?\/>/g)]
      .map((m) => m[0])
      .filter((tag) => tag.includes('type="range"'));
    expect(rangeTags).toHaveLength(2);
    for (const tag of rangeTags) {
      expect(tag).toContain('className="h-11"');
    }
  });

  it("cada slider de foco tem nome acessível: label htmlFor ligado ao id do input (useId)", () => {
    const source = read(ITEM_FIELDS);
    expect(source).toContain("useId()");
    expect(source).toContain("htmlFor={focalPointXId}");
    expect(source).toContain("id={focalPointXId}");
    expect(source).toContain("htmlFor={focalPointYId}");
    expect(source).toContain("id={focalPointYId}");
    // Os rótulos visíveis seguem junto dos controles.
    expect(source).toContain("Foco horizontal");
    expect(source).toContain("Foco vertical");
  });
});
