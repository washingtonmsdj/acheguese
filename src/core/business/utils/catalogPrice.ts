/**
 * Preco do catalogo do dashboard (produtos/servicos) — fonte unica de
 * parse/validacao/formato do campo de preco.
 *
 * Defeito (onda 27): a pagina parseava com
 * `Number(texto.replace(",", "."))` e o servico so exigia finito >= 0.
 * No formato brasileiro isso corrompe dinheiro em silencio:
 * - "1.500" (mil e quinhentos, ponto de milhar) virava 1.5 = R$ 1,50;
 * - "1.234,56" (formato correto) virava NaN e era rejeitado;
 * - "25,505" / "10.999" tem 3 casas: DECIMAL(10,2) das tabelas
 *   business_products/business_services arredonda sem avisar;
 * - acima de 99.999.999,99 o DECIMAL(10,2) estoura e o dono recebia o
 *   erro cru do banco.
 * Editar tambem mostrava String(price) com ponto decimal ("1500.5"),
 * inconsistente com o formato que o dono digita.
 *
 * Regra (mesma do SSOT de dinheiro parseFareMoney/menuMoney): preco
 * valido e finito, >= 0, no maximo 2 casas e dentro do DECIMAL(10,2);
 * vazio = "consultar preco" (null), zero = gratuito. Texto fora do
 * formato e recusado, nunca arredondado nem reinterpretado.
 */

/** Teto do DECIMAL(10,2) de business_products.preco/business_services.price. */
export const CATALOG_PRICE_MAX = 99_999_999.99;

const MAX_CENTS = Math.round(CATALOG_PRICE_MAX * 100);

/**
 * Valor numerico aceito pelo writer: finito, >= 0, <= 2 casas e dentro
 * do DECIMAL(10,2). Null (consultar preco) e valido e tratado a parte.
 */
export function isValidCatalogPrice(value: unknown): value is number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return false;
  }
  const cents = Math.round(value * 100);
  if (Math.abs(value * 100 - cents) > 1e-6) return false;
  return cents <= MAX_CENTS;
}

/**
 * Texto do campo -> preco.
 * Retorna null para vazio (consultar preco), o valor para texto valido
 * e undefined para texto invalido (a pagina mostra o erro de formato).
 *
 * Aceita o formato brasileiro ("1.234,56", "1.500", "25,50", "25,5",
 * "R$ 25,50") e, sem virgula, ponto decimal curto ("25.50", "25.5").
 * Ponto seguido de exatamente 3 digitos e milhar ("1.500" = 1500),
 * nunca decimal de 3 casas.
 */
export function parseCatalogPriceInput(
  raw: string,
): number | null | undefined {
  const text = raw.trim().replace(/^R\$\s*/i, "").trim();
  if (!text) return null;

  let integerPart: string;
  let fractionPart = "";

  // Parse manual (sem regex aninhada: gate de seguranca reprova
  // quantificador dentro de grupo repetido).
  const isDigits = (s: string) => s.length > 0 && [...s].every((c) => c >= "0" && c <= "9");
  const thousands = (s: string): string | undefined => {
    const groups = s.split(".");
    if (groups.length < 2) return undefined;
    if (!isDigits(groups[0]) || groups[0].length > 3) return undefined;
    if (!groups.slice(1).every((g) => g.length === 3 && isDigits(g))) {
      return undefined;
    }
    return groups.join("");
  };

  if (text.includes(",")) {
    // Virgula decimal: parte inteira pura ou com grupos de milhar.
    const parts = text.split(",");
    if (parts.length !== 2) return undefined;
    const [intRaw, fracRaw] = parts;
    if (!isDigits(fracRaw) || fracRaw.length > 2) return undefined;
    const intParsed = isDigits(intRaw) ? intRaw : thousands(intRaw);
    if (!intParsed) return undefined;
    integerPart = intParsed;
    fractionPart = fracRaw;
  } else if (thousands(text)) {
    // So pontos em grupos de 3: milhar brasileiro, sem centavos.
    integerPart = thousands(text) as string;
  } else if (text.includes(".")) {
    const parts = text.split(".");
    if (parts.length !== 2) return undefined;
    const [intRaw, fracRaw] = parts;
    if (!isDigits(intRaw) || !isDigits(fracRaw) || fracRaw.length > 2) {
      return undefined;
    }
    integerPart = intRaw;
    fractionPart = fracRaw;
  } else {
    if (!isDigits(text)) return undefined;
    integerPart = text;
  }

  const cents =
    Number(integerPart) * 100 +
    Number(fractionPart.padEnd(2, "0") || "0");
  if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) return undefined;
  return cents / 100;
}

/** Preco gravado -> texto do campo, no mesmo formato que o parse aceita. */
export function formatCatalogPriceInput(price: number | null): string {
  if (price === null || !isValidCatalogPrice(price)) return "";
  return price.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
