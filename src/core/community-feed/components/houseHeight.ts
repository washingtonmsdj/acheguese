/** Alturas da ladeira, em rem: nenhuma casa fica do tamanho da vizinha. */
const HEIGHTS = [6.5, 5.5, 7, 5.875, 7.375, 6.25, 7.125, 5.625, 6.75] as const;

/** Altura da casa na posição dada, para a ladeira nunca ficar reta. */
export const houseHeight = (index: number) =>
  `${HEIGHTS.at(index % HEIGHTS.length)}rem`;
