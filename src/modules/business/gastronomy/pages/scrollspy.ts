/**
 * Scrollspy do cardápio público: decide qual seção de categoria está ativa
 * conforme a rolagem da página.
 *
 * A regra é pura pra ser testável sem DOM: recebe o topo de cada seção
 * (relativo à viewport, como `getBoundingClientRect().top`) e a linha de
 * ativação (logo abaixo das barras fixas de serviço + categorias). A seção
 * ativa é a última cujo topo já passou da linha; se nenhuma passou, a
 * primeira seção é a ativa (topo do cardápio).
 */

export interface ScrollspySectionPosition {
  id: string;
  top: number;
}

export function pickScrollspyActiveId(
  sections: ScrollspySectionPosition[],
  activationOffset: number,
): string | null {
  if (sections.length === 0) return null;

  let activeId = sections[0].id;
  for (const section of sections) {
    if (section.top <= activationOffset) {
      activeId = section.id;
    } else {
      break;
    }
  }
  return activeId;
}

/** Id DOM estável da seção de uma categoria no cardápio público. */
export function menuCategorySectionId(categoryId: string): string {
  return `menu-category-${categoryId}`;
}

/** Linha de ativação: barras fixas (serviço ~73px + categorias ~69px) + folga. */
export const MENU_SCROLLSPY_ACTIVATION_OFFSET = 168;

/** Margem de rolagem das seções pra não parar atrás das barras fixas. */
export const MENU_SECTION_SCROLL_MARGIN_CLASS = "scroll-mt-[168px]";
