/**
 * SSOT para formatação monetária no sistema.
 *
 * Todos os módulos devem consumir formatBrl/formatBrlCompact daqui.
 * Nunca duplicar Intl.NumberFormat de moeda em componentes ou módulos
 * (travado por tests/architecture/money-ssot.test.ts).
 *
 * Fail-closed: valor não-finito nunca vira "R$ NaN"/"R$ ∞" exibido
 * como verdade — formatBrl* lança RangeError e quem exibe ausência
 * decide o rótulo antes (parseFareMoney/menuMoney viram null).
 * Centavos precisam ser inteiro seguro: 123.4 centavos não é dinheiro.
 */

const BRL_FORMATTER = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const BRL_COMPACT_FORMATTER = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  compactDisplay: 'short',
});

const BRL_NO_CENTS_FORMATTER = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const BRL_INPUT_FORMATTER = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function assertFiniteAmount(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`Valor monetário inválido: ${String(value)}`);
  }
  // -0 não é dívida de zero: nunca "-R$ 0,00".
  return value === 0 ? 0 : value;
}

function assertCents(valueInCents: number): number {
  if (!Number.isSafeInteger(valueInCents)) {
    throw new RangeError(
      `Centavos inválidos (inteiro seguro esperado): ${String(valueInCents)}`,
    );
  }
  return valueInCents === 0 ? 0 : valueInCents;
}

export function formatBrl(value: number): string {
  return BRL_FORMATTER.format(assertFiniteAmount(value));
}

export function formatBrlNoCents(value: number): string {
  return BRL_NO_CENTS_FORMATTER.format(assertFiniteAmount(value));
}

export function formatBrlFromCents(valueInCents: number): string {
  return formatBrl(assertCents(valueInCents) / 100);
}

export function formatBrlFromCentsNoCents(valueInCents: number): string {
  return formatBrlNoCents(assertCents(valueInCents) / 100);
}

export function formatBrlCompact(value: number): string {
  const amount = assertFiniteAmount(value);
  if (Math.abs(amount) >= 1000) {
    return BRL_COMPACT_FORMATTER.format(amount);
  }

  return formatBrl(amount);
}

export interface ResolvedProductPrice {
  /** Preço regular válido (>= 0 e finito), ou null se ausente/inválido. */
  regularPrice: number | null;
  /** Promocional só quando é oferta de verdade (ver abaixo), senão null. */
  promotionalPrice: number | null;
  /** Preço a exibir/cobrar na vitrine: promocional válido ou regular. */
  displayPrice: number | null;
}

function validProductPrice(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value === 0
      ? 0
      : value
    : null;
}

/**
 * SSOT do preço promocional de produto (catálogo público e detalhe da
 * empresa decidem igual, sem truthiness por componente):
 * - promocional 0 é oferta válida (grátis), não ausência;
 * - promocional >= regular não é desconto: não anuncia "Oferta" falsa
 *   nem eleva o preço exibido acima do regular;
 * - negativo/NaN/infinito/ausente é ausência declarada (null), nunca
 *   preço fabricado nem RangeError derrubando o card;
 * - sem regular válido, promocional válido ainda é o preço exibido.
 */
export function resolveProductPrice(
  price: unknown,
  promotionalPrice: unknown,
): ResolvedProductPrice {
  const regularPrice = validProductPrice(price);
  const promo = validProductPrice(promotionalPrice);
  const resolvedPromo =
    promo !== null && (regularPrice === null || promo < regularPrice)
      ? promo
      : null;
  return {
    regularPrice,
    promotionalPrice: resolvedPromo,
    displayPrice: resolvedPromo ?? regularPrice,
  };
}

/**
 * Moeda dinâmica (catálogo/billing/engagement): centavos inteiros
 * seguros + código ISO de 3 letras. Código inválido, centavo
 * fracionado ou não-finito vira null (ausência declarada de quem
 * chama), nunca RangeError derrubando a tela nem "XYZ 12.34"
 * fabricado. Código ausente/vazio é BRL, contrato dos chamadores.
 */
export function formatCurrencyFromCents(
  amountCents: unknown,
  currencyCode?: unknown,
): string | null {
  if (!Number.isSafeInteger(amountCents)) return null;
  const code =
    currencyCode === null || currencyCode === undefined || currencyCode === ''
      ? 'BRL'
      : typeof currencyCode === 'string'
        ? currencyCode.trim().toUpperCase()
        : '';
  if (!/^[A-Z]{3}$/.test(code)) return null;
  try {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: code,
    }).format((amountCents as number) / 100);
  } catch {
    return null;
  }
}

/**
 * Arredondamento canônico para 2 casas (cálculo interno de carrinho/
 * pedido). Não-finito lança; -0 normaliza para 0. Não valida sinal
 * nem teto: quem chama decide a regra de negócio antes.
 */
export function roundBrlAmount(value: number, fieldName = 'value'): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${fieldName} must be a valid number.`);
  }
  const rounded = Number(value.toFixed(2));
  return rounded === 0 ? 0 : rounded;
}

/**
 * Conversão canônica reais → centavos inteiros (valor já calculado ou
 * vindo do banco, ex.: DECIMAL(10,2); não é parser de texto digitado —
 * quem recebe entrada do usuário valida casas antes). Não-finito ou
 * centavos fora do inteiro seguro lança em vez de virar NaN exibido;
 * -0 normaliza para 0. Sinal é de quem chama (ajuste pode ser negativo).
 */
export function brlAmountToCents(value: number, fieldName = 'value'): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${fieldName} must be a valid number.`);
  }
  const cents = Math.round(value * 100);
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`${fieldName} must be a valid number.`);
  }
  return cents === 0 ? 0 : cents;
}

/** Centavos inteiros seguros → reais (inverso exato de brlAmountToCents). */
export function centsToBrlAmount(valueInCents: number): number {
  return assertCents(valueInCents) / 100;
}

/**
<<<<<<< ours
 * Entrada digitada PT-BR → reais (SSOT de parse de preço em formulário).
 * Aceita "1.234,56" (milhar com ponto, decimal com vírgula), "25,50",
 * "25.50" (decimal com ponto, sem milhar), "1.234" (milhar inteiro) e
 * "25", com "R$" opcional. Inválido — agrupamento quebrado ("1.23,45"),
 * mais de 2 casas ("25,505"), formato US ("1,234.56"), texto — vira
 * null, nunca um número adivinhado: quem chama distingue campo vazio
 * (ausência) de inválido (erro) antes de chamar. Sinal é preservado;
 * regra de negócio (ex.: preço >= 0) é de quem chama. A conversão é em
 * centavos inteiros: "1.234,56" é exatamente 1234.56, sem float sujo.
 */
export function parseBrlInput(value: string): number | null {
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(/^R\$\s*/i, '');
  const match =
    /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(text) ??
    /^(-?)(\d+)\.(\d{1,2})$/.exec(text);
  if (!match) return null;
  const [, sign, integerPart, fractionPart = ''] = match;
  const cents =
    Number(integerPart.replace(/\./g, '')) * 100 +
    Number(fractionPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  const amount = cents / 100;
  return amount === 0 ? 0 : sign === '-' ? -amount : amount;
}

/**
 * Reais → texto inicial de campo de preço PT-BR, sem "R$":
 * 1234.56 → "1.234,56", 25.5 → "25,50" (inverso de parseBrlInput).
 * Não-finito ou mais de 2 casas lança em vez de arredondar calado e
 * mudar o preço num salvar sem edição.
 */
export function formatBrlInput(value: number): string {
  const amount = assertFiniteAmount(value);
  if (Math.abs(amount * 100 - brlAmountToCents(amount)) > 1e-6) {
    throw new RangeError(`Valor monetário inválido: ${String(value)}`);
  }
  return BRL_INPUT_FORMATTER.format(amount);
=======
 * Parser SSOT de preço digitado em pt-BR (cartão 196): ponto é milhar
 * em grupos de 3, vírgula é decimal de 1–2 casas, `R$`/espaços ok.
 * Fail-closed: vazio, ponto-decimal ("25.50"), >2 casas, lixo ou
 * negativo viram null — nunca um valor 1000× menor em silêncio
 * ("1.500" é mil e quinhentos, não R$ 1,50). Zero é válido (grátis
 * ≠ sem preço; ausência quem chama representa antes, ex.: null).
 */
export function parseBrlInputToCents(raw: string): number | null {
  const text = raw.trim().replace(/^R\$\s*/i, '');
  if (!text) return null;
  const match = /^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const cents =
    Number(match[1].replace(/\./g, '')) * 100 +
    Number((match[2] ?? '0').padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

const BRL_INPUT_FORMATTER = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Valor salvo → texto do campo de preço (round-trip com
 * parseBrlInputToCents): 1500 → "1.500,00". Reabrir edição com
 * String(value) gerava ponto-decimal que o parser recusa.
 */
export function formatBrlForInput(value: number): string {
  return BRL_INPUT_FORMATTER.format(assertFiniteAmount(value));
>>>>>>> theirs
}
