/**
 * menuItemNumbers - portao de escrita dos numeros do cardapio.
 *
 * Juizes dos campos numericos que `MenuService` grava em `menu_items`,
 * `menu_item_variants` e `menu_item_addons`, chamados pelas escritas
 * (createItem, updateItem, createVariation, createAddon) ANTES de
 * qualquer ida ao banco. O contrato vem da migration 20260418040000:
 *
 * - `menu_items.base_price` / `menu_item_addons.price`: DECIMAL(10,2)
 *   NOT NULL com CHECK >= 0 - negativo so morria no erro cru da
 *   constraint (em ingles) e NaN GRAVA (o numeric do Postgres aceita
 *   NaN e NaN >= 0 passa no CHECK), virando o preco envenenado que a
 *   jornada do cliente precisou barrar no carrinho e na ordenacao.
 *   No app: dinheiro so e provado quando finito >= 0; zero provado
 *   vale (item gratis / adicional gratis).
 * - `menu_items.preparation_time`: INTEGER com CHECK > 0 - sem portao,
 *   0/negativo morriam no erro cru e fracionario era arredondado em
 *   silencio pelo cast pra INTEGER. No app: inteiro > 0.
 * - `menu_item_variants.price_adjustment`: DECIMAL(10,2) SEM check e
 *   negativo e legitimo por desenho ("pode ser negativo para
 *   desconto", na propria migration) - o juiz e so finitude: NaN,
 *   infinito ou tipo errado nao sao ajuste, sao veneno que atravessa
 *   pro preco final do cliente.
 * - `menu_item_addons.max_quantity`: INTEGER NOT NULL com CHECK > 0 -
 *   inteiro > 0.
 *
 * Preco e obrigatorio no create de item e de adicional e no ajuste da
 * variacao: ausente/null nesses caminhos nao e "limpar a coluna" (as
 * colunas sao NOT NULL), e numero sem prova. No update do item, campo
 * ausente (undefined) nao e julgado; null e julgado e recusado, porque
 * o update gravaria null na coluna NOT NULL. Tempo de preparo e
 * quantidade maxima sao anulaveis/tem padrao: ausente ou null nao e
 * julgado (null limpa o tempo; a quantidade cai no padrao do servico).
 *
 * Onda 26 — os numeros de METADATA do item (createItem / updateItem):
 * - `menu_items.calories`: INTEGER com CHECK >= 0 (mesma migration),
 *   anulavel. No create, a guarda parcial de finitude deixava passar
 *   negativo (erro cru da constraint) e fracionario (cast pra INTEGER
 *   arredondava em silencio) e convertia NaN em null em silencio; no
 *   update o valor ia cru. No app: inteiro >= 0.
 * - `menu_items.spicy_level`: INTEGER com CHECK BETWEEN 1 AND 5,
 *   anulavel — mesmo desenho: inteiro de 1 a 5 (o formulario do modulo
 *   declara o mesmo contrato: int, min 1, max 5).
 * - `stock_quantity` / `stock_alert_threshold`: nao tem coluna — vivem
 *   no `metadata` jsonb, sem CHECK nenhum. O contrato e o do proprio
 *   modulo (ItemForm.model: int >= 0; ItemCard: 0 = esgotado, > 0 e
 *   <= limite = alerta de estoque baixo; o filtro de disponibilidade
 *   compara o texto `metadata->>stock_quantity` com '0', entao
 *   negativo fingia estoque). No app: inteiro >= 0.
 * Os quatro sao anulaveis por desenho: ausente (undefined) nao e
 * julgado e null limpa/sem controle — so valor PRESENTE e julgado.
 */
import { isValidMenuPrice, isValidPriceAdjustment } from './menuMoney';

// SSOT do dinheiro: a regra de preco/ajuste e a de `menuMoney`
// (finito, sinal conforme o campo, no maximo 2 casas — DECIMAL(10,2)
// arredondaria o excedente em silencio). Aqui so se exige o tipo
// numerico do input de escrita: string numerica e leitura do banco,
// nao prova de escrita, e segue recusada.
function isProvenMoney(value: unknown): value is number {
  return typeof value === 'number' && isValidMenuPrice(value);
}

function isProvenPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isProvenNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && isValidPriceAdjustment(value);
}

export interface MenuItemNumericInput {
  price?: number | null;
  preparation_time_min?: number | null;
}

/**
 * Numeros do item do cardapio (createItem / updateItem).
 * `priceRequired` distingue os dois: no create o preco e obrigatorio;
 * no update ele so e julgado quando vem no input (!== undefined).
 */
export function validateMenuItemNumbers(
  input: MenuItemNumericInput,
  options: { priceRequired: boolean },
): string | null {
  if (options.priceRequired) {
    if (!isProvenMoney(input.price)) {
      return 'O preço do item deve ser um valor válido, maior ou igual a zero.';
    }
  } else if (input.price !== undefined && !isProvenMoney(input.price)) {
    return 'O preço do item deve ser um valor válido, maior ou igual a zero.';
  }

  if (
    input.preparation_time_min !== undefined &&
    input.preparation_time_min !== null &&
    !isProvenPositiveInteger(input.preparation_time_min)
  ) {
    return 'O tempo de preparo deve ser um número inteiro de minutos, maior que zero.';
  }

  return null;
}

export interface MenuItemMetadataNumericInput {
  nutritional_info?: Record<string, unknown> | null;
  stock_quantity?: unknown;
  stock_alert_threshold?: unknown;
}

/**
 * Numeros de metadata do item (createItem / updateItem): calorias e
 * nivel de picancia chegam pelo registro solto `nutritional_info`;
 * estoque e limite de alerta chegam como campos do input e sao
 * gravados no `metadata` jsonb. Campo ausente ou null nao e julgado
 * (as colunas sao anulaveis e null no estoque = sem controle); valor
 * presente precisa ser provado: calorias inteiro >= 0, picancia
 * inteiro entre 1 e 5, estoque e limite inteiros >= 0.
 */
export function validateMenuItemMetadataNumbers(
  input: MenuItemMetadataNumericInput,
): string | null {
  const nutritionalInfo =
    input.nutritional_info &&
    typeof input.nutritional_info === 'object' &&
    !Array.isArray(input.nutritional_info)
      ? input.nutritional_info
      : {};

  if (
    nutritionalInfo.calories !== undefined &&
    nutritionalInfo.calories !== null &&
    !isProvenNonNegativeInteger(nutritionalInfo.calories)
  ) {
    return 'As calorias do item devem ser um número inteiro, maior ou igual a zero.';
  }

  if (
    nutritionalInfo.spicy_level !== undefined &&
    nutritionalInfo.spicy_level !== null &&
    !(
      isProvenNonNegativeInteger(nutritionalInfo.spicy_level) &&
      nutritionalInfo.spicy_level >= 1 &&
      nutritionalInfo.spicy_level <= 5
    )
  ) {
    return 'O nível de picância do item deve ser um número inteiro entre 1 e 5.';
  }

  if (
    input.stock_quantity !== undefined &&
    input.stock_quantity !== null &&
    !isProvenNonNegativeInteger(input.stock_quantity)
  ) {
    return 'A quantidade em estoque deve ser um número inteiro, maior ou igual a zero.';
  }

  if (
    input.stock_alert_threshold !== undefined &&
    input.stock_alert_threshold !== null &&
    !isProvenNonNegativeInteger(input.stock_alert_threshold)
  ) {
    return 'O limite de alerta de estoque deve ser um número inteiro, maior ou igual a zero.';
  }

  return null;
}

export interface MenuVariationNumericInput {
  price_adjustment?: number | null;
}

/**
 * Ajuste de preco da variacao (createVariation): obrigatorio e finito.
 * Negativo finito e desconto legitimo por desenho e segue valendo.
 */
export function validateMenuVariationNumbers(
  input: MenuVariationNumericInput,
): string | null {
  if (!isFiniteNumber(input.price_adjustment)) {
    return 'O ajuste de preço da variação deve ser um valor válido.';
  }

  return null;
}

export interface MenuAddonNumericInput {
  price?: number | null;
  max_quantity?: number | null;
}

/**
 * Numeros do adicional (createAddon): preco obrigatorio finito >= 0;
 * quantidade maxima julgada quando presente (inteiro > 0).
 */
export function validateMenuAddonNumbers(
  input: MenuAddonNumericInput,
): string | null {
  if (!isProvenMoney(input.price)) {
    return 'O preço do adicional deve ser um valor válido, maior ou igual a zero.';
  }

  if (
    input.max_quantity !== undefined &&
    input.max_quantity !== null &&
    !isProvenPositiveInteger(input.max_quantity)
  ) {
    return 'A quantidade máxima do adicional deve ser um número inteiro, maior que zero.';
  }

  return null;
}
