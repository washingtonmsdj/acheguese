/**
 * gastronomyProfileNumbers - portao de escrita dos numeros do perfil.
 *
 * Juiz unico dos campos numericos que `GastronomyProfileService` grava em
 * `gastronomy_profiles`, chamado por create e update ANTES de qualquer ida
 * ao banco. O contrato vem da migration 20260418040000:
 *
 * - `delivery_fee` / `minimum_order`: DECIMAL(10,2) SEM check no banco -
 *   negativo grava (desconto inventado) e NaN grava (o numeric do Postgres
 *   aceita NaN), envenenando a leitura do cliente. No app: dinheiro so e
 *   provado quando finito >= 0; zero provado vale (entrega gratis / sem
 *   pedido minimo).
 * - `delivery_time_min` / `delivery_time_max`: INTEGER com CHECK > 0 e a
 *   trava cruzada `delivery_time_max >= delivery_time_min`. Sem portao, o
 *   erro cru da constraint era a unica resposta e tempo fracionario era
 *   arredondado em silencio pelo cast pra INTEGER. No app: inteiro > 0 e,
 *   quando os dois vem no mesmo input, max >= min.
 * - `seating_capacity`: INTEGER com CHECK > 0 - inteiro > 0.
 *
 * Campo ausente (undefined) nao e julgado; null tambem nao (no update,
 * null limpa a coluna - as colunas sao anulaveis por desenho).
 */

export interface GastronomyProfileNumericInput {
  delivery_fee?: number | null;
  delivery_time_min?: number | null;
  delivery_time_max?: number | null;
  minimum_order?: number | null;
  seating_capacity?: number | null;
}

function isPresent(value: number | null | undefined): value is number {
  return value !== undefined && value !== null;
}

function isProvenMoney(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isProvenPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/**
 * Devolve a mensagem de erro em PT do primeiro campo sem prova, ou null
 * quando todos os campos presentes estao provados.
 */
export function validateGastronomyProfileNumbers(
  input: GastronomyProfileNumericInput,
): string | null {
  if (isPresent(input.delivery_fee) && !isProvenMoney(input.delivery_fee)) {
    return 'A taxa de entrega deve ser um valor valido, maior ou igual a zero.';
  }

  if (isPresent(input.minimum_order) && !isProvenMoney(input.minimum_order)) {
    return 'O pedido minimo deve ser um valor valido, maior ou igual a zero.';
  }

  if (isPresent(input.delivery_time_min) && !isProvenPositiveInteger(input.delivery_time_min)) {
    return 'O tempo minimo de entrega deve ser um numero inteiro de minutos, maior que zero.';
  }

  if (isPresent(input.delivery_time_max) && !isProvenPositiveInteger(input.delivery_time_max)) {
    return 'O tempo maximo de entrega deve ser um numero inteiro de minutos, maior que zero.';
  }

  if (
    isPresent(input.delivery_time_min) &&
    isPresent(input.delivery_time_max) &&
    isProvenPositiveInteger(input.delivery_time_min) &&
    isProvenPositiveInteger(input.delivery_time_max) &&
    input.delivery_time_max < input.delivery_time_min
  ) {
    return 'O tempo maximo de entrega nao pode ser menor que o tempo minimo.';
  }

  if (isPresent(input.seating_capacity) && !isProvenPositiveInteger(input.seating_capacity)) {
    return 'A capacidade de lugares deve ser um numero inteiro, maior que zero.';
  }

  return null;
}
