/**
 * SQL Sanitization Utilities
 *
 * SSOT único de sanitização de texto do usuário para filtros
 * ILIKE do PostgREST/Supabase. Nenhum caller deve montar seu
 * próprio replace de wildcards: helper local divergente foi a
 * causa de buscas com wildcard escapando (onda 279).
 */

/**
 * Sanitiza string para uso em queries ILIKE do Supabase.
 *
 * Remove os três wildcards que o PostgREST/Postgres reconhecem
 * em LIKE/ILIKE: `%` e `_` do SQL e `*`, que o PostgREST trata
 * como alias de `%` nos filtros like/ilike — sem remover o `*`,
 * buscar "*" virava "%%" (casa tudo) e "p*daria" alargava a
 * busca. Também remove os separadores da expressão `.or(...)`
 * do PostgREST (parênteses e vírgula) e caracteres de controle
 * de statement. Termo só de wildcards sanitiza para '' e os
 * builders abaixo devolvem null (nenhum filtro curinga).
 *
 * @param input - String a ser sanitizada
 * @returns String sanitizada
 */
export function sanitizeForILike(input: string): string {
  if (!input || typeof input !== 'string') {
    return '';
  }

  // Remove caracteres especiais que podem ser usados em SQL injection
  // Mantém apenas letras, números, espaços e alguns caracteres seguros
  return input
    .replace(/[(),]/g, '')
    .replace(/\/\*/g, '') // Remove início de comentário de bloco
    .replace(/\*\//g, '') // Remove fim de comentário de bloco
    // Remove wildcards do SQL e do PostgREST (`*` é traduzido para `%`
    // no servidor, antes do Postgres — escapar não é confiável, remover é
    // fail-closed: termo só-de-wildcard vira vazio e o chamador não busca).
    .replace(/[%_*\\]/g, '')
    .replace(/['";]/g, '') // Remove aspas e ponto-e-vírgula
    .replace(/--/g, '') // Remove comentários SQL
    .trim()
    .slice(0, 100); // Limita tamanho para prevenir DoS
}

const ACCENTABLE_LETTER =
  /[aeioucnyáàâãäéèêëíìîïóòôõöúùûüçñýÿ]/gi;

/**
 * Termo ILIKE insensível a acento sem depender de unaccent no PostgREST:
 * o ILIKE do Postgres é sensível a acento ("farmacia" não casa
 * "Farmácia", e vice-versa), então cada letra acentuável vira `_`
 * (wildcard de um caractere, casa a forma com ou sem acento).
 * Guardas de precisão: termo curto (< 4) ou com menos de 2 letras-âncora
 * fica literal — "sao" não vira "s__" casando qualquer palavra.
 */
export function accentInsensitiveILikeTerm(sanitized: string): string {
  if (sanitized.length < 4) return sanitized;
  const wildcarded = sanitized.replace(ACCENTABLE_LETTER, '_');
  const anchors = wildcarded.replace(/[^a-z0-9]/gi, '').length;
  return anchors >= 2 ? wildcarded : sanitized;
}

/**
 * Cria um padrao seguro para uso em ILIKE.
 */
export function buildSafeILikePattern(input: string | null | undefined): string | null {
  const sanitized = sanitizeForILike(input ?? '');
  return sanitized ? `%${accentInsensitiveILikeTerm(sanitized)}%` : null;
}

/**
 * Cria uma expressao segura para Supabase .or com filtros ILIKE.
 * Inclui o termo exato e a variante sem acento (quando diferente),
 * para a busca global achar "Farmácia" a partir de "farmacia".
 *
 * Consulta com varios termos casa termo a termo (AND de ORs: cada
 * termo precisa aparecer em algum campo), mesmo contrato multi-termo
 * do Perto de mim/mapa/feed. Como frase exata, "salao de beleza"
 * nunca casava "Salão Beleza Pura" nem categoria "beleza" — vazio
 * falso ate para as sugestoes do proprio sistema ("pedreiro pituba").
 * Termo repetido nao duplica clausula; teto de termos distintos
 * mantem a URL do PostgREST bounded (sanitize ja limita a 100 chars).
 */
const MAX_SEARCH_TERMS = 8;

export function buildSafeOrILikeFilter(
  columns: readonly string[],
  input: string | null | undefined,
): string | null {
  const sanitized = sanitizeForILike(input ?? '');
  if (!sanitized || columns.length === 0) return null;

  const words: string[] = [];
  const seen = new Set<string>();
  for (const word of sanitized.split(/\s+/)) {
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(word);
    if (words.length >= MAX_SEARCH_TERMS) break;
  }

  const orForWord = (word: string): string => {
    const terms = [...new Set([word, accentInsensitiveILikeTerm(word)])];
    return columns
      .flatMap((column) => terms.map((term) => `${column}.ilike.%${term}%`))
      .join(',');
  };

  if (words.length === 1) return orForWord(words[0]);
  return `and(${words.map((word) => `or(${orForWord(word)})`).join(',')})`;
}

/**
 * Um filtro .or() por termo da busca (AND entre termos, OR entre
 * colunas/variantes), para consumidores que aplicam um .or() por termo
 * (gastronomia). Termos repetidos (caixa ignorada) e além do teto são
 * descartados; busca só com separadores devolve [].
 */
export function buildSafeOrILikeFilters(
  columns: readonly string[],
  input: string | null | undefined,
): string[] {
  if (!input || columns.length === 0) return [];
  const seen = new Set<string>();
  const filters: string[] = [];
  for (const rawTerm of input.split(/\s+/)) {
    const term = sanitizeForILike(rawTerm);
    const key = term.toLocaleLowerCase();
    if (!term || seen.has(key)) continue;
    seen.add(key);
    const filter = buildSafeOrILikeFilter(columns, term);
    if (filter) filters.push(filter);
    if (filters.length >= 6) break;
  }
  return filters;
}
