import { isValidMenuPrice, parseMenuPrice } from "../../services/menuMoney";

/**
 * Números do gestor de pizzaria (tamanhos, sabores, bordas e massas) —
 * onda 287A.
 *
 * Antes: o `PizzaAdminPanel` convertia o campo digitado com
 * `Number(formData.base_price) || 0` (idem preço da borda, ajuste da
 * massa e `max_flavors || 1`). Campo vazio, texto inválido ou preço
 * com mais de 2 casas virava 0 em silêncio — tamanho/sabor grátis na
 * vitrine do cliente sem o gestor ter digitado zero — e negativo ia
 * cru até a CHECK do banco (erro em inglês). O `PizzaAdminService`
 * não tinha juiz nenhum: NaN de qualquer chamador gravava, porque o
 * numeric do Postgres aceita NaN e NaN passa em `CHECK >= 0`
 * (migration 20260425134000: base_price/price/price_adjustment
 * DECIMAL(10,2) NOT NULL CHECK >= 0; max_flavors CHECK 1..4;
 * slices/diameter_cm anuláveis CHECK > 0).
 *
 * Contrato único, reusando o SSOT de dinheiro do cardápio
 * (`parseMenuPrice`/`isValidMenuPrice`: finito, >= 0, no máximo
 * 2 casas — zero EXPLÍCITO continua valendo, borda/massa grátis é
 * legítimo; o que não vale é ausência/inválido fingindo zero):
 * - dinheiro obrigatório e provado nos quatro cadastros;
 * - `max_flavors` inteiro de 1 a 4 (o que o painel declara);
 * - `slices` anulável, inteiro de 1 a 24, e `diameter_cm` anulável,
 *   inteiro de 10 a 80 — os limites que o próprio painel e o
 *   ItemForm de pizza declaram, mas que nenhum caminho impunha
 *   (o botão de salvar nem é submit, então min/max do input não
 *   barravam nada e fracionário era arredondado pelo cast INTEGER).
 */

function isIntegerInRange(value: unknown, min: number, max: number): boolean {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

export interface PizzaSizeNumericInput {
  base_price: unknown;
  max_flavors: unknown;
  slices?: unknown;
  diameter_cm?: unknown;
}

export function validatePizzaSizeNumbers(
  input: PizzaSizeNumericInput,
): string | null {
  if (!isValidMenuPrice(input.base_price)) {
    return "O preço base do tamanho deve ser um valor válido, maior ou igual a zero.";
  }
  if (!isIntegerInRange(input.max_flavors, 1, 4)) {
    return "O máximo de sabores deve ser um número inteiro entre 1 e 4.";
  }
  if (
    input.slices !== undefined &&
    input.slices !== null &&
    !isIntegerInRange(input.slices, 1, 24)
  ) {
    return "O número de fatias deve ser um número inteiro entre 1 e 24.";
  }
  if (
    input.diameter_cm !== undefined &&
    input.diameter_cm !== null &&
    !isIntegerInRange(input.diameter_cm, 10, 80)
  ) {
    return "O diâmetro deve ser um número inteiro entre 10 e 80 cm.";
  }
  return null;
}

export function validatePizzaFlavorNumbers(input: {
  base_price: unknown;
}): string | null {
  return isValidMenuPrice(input.base_price)
    ? null
    : "O preço base do sabor deve ser um valor válido, maior ou igual a zero.";
}

export function validatePizzaEdgeNumbers(input: {
  price: unknown;
}): string | null {
  return isValidMenuPrice(input.price)
    ? null
    : "O preço da borda deve ser um valor válido, maior ou igual a zero.";
}

export function validatePizzaDoughNumbers(input: {
  price_adjustment: unknown;
}): string | null {
  // Diferente do ajuste de variação do cardápio (que pode ser desconto),
  // o ajuste da massa tem CHECK >= 0 no banco: negativo é inválido aqui.
  return isValidMenuPrice(input.price_adjustment)
    ? null
    : "O ajuste de preço da massa deve ser um valor válido, maior ou igual a zero.";
}

/**
 * Campo de dinheiro do formulário: vazio/inválido é ausência de prova
 * (null), nunca zero. "0" digitado é zero provado e volta 0.
 */
export function parsePizzaMoneyInput(value: string): number | null {
  return parseMenuPrice(value);
}

/** Campo inteiro obrigatório do formulário: vazio/inválido/fora da faixa é null. */
export function parsePizzaIntegerInput(
  value: string,
  min: number,
  max: number,
): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return isIntegerInRange(parsed, min, max) ? parsed : null;
}

/**
 * Campo inteiro anulável do formulário: vazio limpa o campo (null),
 * inválido/fora da faixa é undefined — o chamador recusa em vez de
 * gravar NaN ou apagar o valor em silêncio.
 */
export function parsePizzaOptionalIntegerInput(
  value: string,
  min: number,
  max: number,
): number | null | undefined {
  if (value.trim() === "") return null;
  return parsePizzaIntegerInput(value, min, max) ?? undefined;
}
