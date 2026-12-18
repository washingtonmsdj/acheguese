/**
 * SQL Sanitization Utilities
 * 
 * Funções para sanitizar inputs antes de usar em queries SQL
 * Previne SQL injection e outros ataques
 * 
 * @version 1.0.0
 */

/**
 * Sanitiza string para uso em queries ILIKE do Supabase
 * Remove caracteres especiais que podem causar SQL injection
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
    .replace(/[%_\\]/g, '') // Remove wildcards do SQL
    .replace(/['";]/g, '') // Remove aspas e ponto-e-vírgula
    .replace(/--/g, '') // Remove comentários SQL
    .replace(/\/\*/g, '') // Remove início de comentário de bloco
    .replace(/\*\//g, '') // Remove fim de comentário de bloco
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
 */
export function buildSafeOrILikeFilter(
  columns: readonly string[],
  input: string | null | undefined,
): string | null {
  const sanitized = sanitizeForILike(input ?? '');
  if (!sanitized || columns.length === 0) return null;

  const terms = [...new Set([sanitized, accentInsensitiveILikeTerm(sanitized)])];
  return columns
    .flatMap((column) => terms.map((term) => `${column}.ilike.%${term}%`))
    .join(',');
}

/**
 * Um filtro .or() por termo da busca (AND entre termos, OR entre
 * colunas/variantes): "pizza calabresa" acha "Pizza de calabresa" sem
 * exigir substring contígua, e cada termo carrega a variante
 * insensível a acento de buildSafeOrILikeFilter. Termos repetidos
 * (caixa ignorada) e além do teto são descartados; busca só com
 * separadores devolve [] (nenhum filtro inventado).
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

/**
 * Sanitiza array de strings para uso em queries
 * 
 * @param inputs - Array de strings a serem sanitizadas
 * @returns Array de strings sanitizadas
 */
export function sanitizeArrayForILike(inputs: string[]): string[] {
  if (!Array.isArray(inputs)) {
    return [];
  }

  return inputs
    .filter(input => typeof input === 'string')
    .map(sanitizeForILike)
    .filter(input => input.length > 0);
}

/**
 * Valida se uma string é segura para uso em queries
 * 
 * @param input - String a ser validada
 * @returns true se a string é segura
 */
export function isQuerySafe(input: string): boolean {
  if (!input || typeof input !== 'string') {
    return false;
  }

  // Verifica se contém padrões suspeitos
  const suspiciousPatterns = [
    /['";]/,           // Aspas
    /--/,              // Comentários SQL
    /\/\*/,            // Comentários de bloco
    /\*\//,            // Fim de comentário
    /union\s+select/i, // UNION SELECT
    /drop\s+table/i,   // DROP TABLE
    /delete\s+from/i,  // DELETE FROM
    /insert\s+into/i,  // INSERT INTO
    /update\s+\w+\s+set/i, // UPDATE SET
  ];

  return !suspiciousPatterns.some(pattern => pattern.test(input));
}

/**
 * Escapa caracteres especiais para uso seguro em queries
 * 
 * @param input - String a ser escapada
 * @returns String escapada
 */
export function escapeForQuery(input: string): string {
  if (!input || typeof input !== 'string') {
    return '';
  }

  return input
    .replace(/\\/g, '\\\\')  // Escapa backslash
    .replace(/'/g, "''")     // Escapa aspas simples (padrão SQL)
    .replace(/"/g, '\\"')    // Escapa aspas duplas
    .replace(/\n/g, '\\n')   // Escapa quebras de linha
    .replace(/\r/g, '\\r')   // Escapa retorno de carro
    .replace(/\t/g, '\\t');  // Escapa tabs
}
