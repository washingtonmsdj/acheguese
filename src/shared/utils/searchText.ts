/**
 * Normalização de texto para busca client-side (SSOT).
 *
 * Busca em português não pode ser cega a acento: "acai" precisa achar
 * "Açaí" e "maracujá" precisa achar "maracuja". Dobra caixa e diacríticos
 * (NFD sem marcas combinantes) dos dois lados da comparação.
 */
export function foldSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase();
}

/**
 * Casa a consulta contra o texto buscável termo a termo (AND): todos os
 * termos precisam aparecer, em qualquer ordem — "calabresa pizza" acha
 * "Pizza de calabresa". Consulta vazia casa tudo.
 */
export function matchesSearchQuery(
  searchableText: string,
  query: string,
): boolean {
  const terms = foldSearchText(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const foldedText = foldSearchText(searchableText);
  return terms.every((term) => foldedText.includes(term));
}
