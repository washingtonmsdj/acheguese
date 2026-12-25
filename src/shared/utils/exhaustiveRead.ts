/**
 * Leitura exaustiva paginada (SSOT).
 *
 * Uma consulta unica ao PostgREST devolve no maximo o teto de linhas do
 * servidor (1000 por padrao no Supabase), sem erro e sem sinal de corte:
 * lista "completa" sem `.range()` truncava em silencio. Quem promete o
 * conjunto inteiro pagina ate esgotar; quem promete pagina/top-N declara
 * o limite na propria consulta e nao usa este helper.
 *
 * Contrato:
 * - `buildPage(from, to)` monta a consulta da pagina (filtros + ordem
 *   estavel com desempate unico, ex.: `display_order` + `id`) e aplica
 *   `.range(from, to)`. A consulta e remontada a cada pagina porque o
 *   builder do PostgREST nao e reutilizavel apos o await.
 * - Erro em qualquer pagina devolve `{ data: null, error }`: nada de
 *   lista parcial disfarcada de completa. O chamador preserva a postura
 *   dele (lancar, `[]`, `null`).
 * - `.in(ids)` com lista grande estoura o tamanho da URL antes do teto
 *   de linhas: `fetchAllRowsInChunks` fatia os ids e pagina cada lote.
 * - Premissa declarada: `max_rows` do PostgREST >= 1000 (padrao
 *   Supabase). O loop para em pagina parcial; se o teto do servidor
 *   cair abaixo do tamanho da pagina, a primeira pagina volta parcial
 *   e o truncamento silencioso volta. Conferir `max_rows` no
 *   inspetor #660 antes de baixar esse teto no projeto.
 * - Sem teto de paginas/linhas de proposito: quem promete o conjunto
 *   inteiro paga N requisicoes em serie e o conjunto em memoria.
 *   Tabela que cresce sem limite nao deve usar este helper.
 * - Servico que ja monta a consulta num builder com `.range()` usa
 *   `fetchAllQueryRows(buildQuery)`: o builder e remontado a cada
 *   pagina e o contrato de erro e o mesmo. Helper local
 *   `fetchAll*Rows` duplicando este loop e proibido pelo guard
 *   `pagination-helpers-ssot`.
 */

export const EXHAUSTIVE_READ_PAGE_SIZE = 1000;
export const EXHAUSTIVE_READ_ID_CHUNK_SIZE = 100;

export type ExhaustiveReadError = { message?: string | null; code?: string | null } | null;

export interface ExhaustiveReadResult<TRow> {
  data: TRow[] | null;
  error: ExhaustiveReadError;
}

export async function fetchAllRows<TRow>(
  buildPage: (from: number, to: number) => PromiseLike<ExhaustiveReadResult<TRow>>,
  pageSize: number = EXHAUSTIVE_READ_PAGE_SIZE,
): Promise<ExhaustiveReadResult<TRow>> {
  const size = Math.max(1, Math.floor(pageSize) || EXHAUSTIVE_READ_PAGE_SIZE);
  const rows: TRow[] = [];
  let from = 0;

  for (;;) {
    const { data, error } = await buildPage(from, from + size - 1);
    if (error) return { data: null, error };

    if (!Array.isArray(data)) {
      return { data: null, error: { message: 'Resposta inválida: esperado array de linhas' } };
    }
    const page = data;
    rows.push(...page);
    if (page.length < size) return { data: rows, error: null };
    from += size;
  }
}

/** Consulta paginavel: builder remontavel com `.range(from, to)`. */
export interface RangeableQuery<TRow> {
  range(from: number, to: number): PromiseLike<ExhaustiveReadResult<TRow>>;
}

export async function fetchAllQueryRows<TRow>(
  buildQuery: () => RangeableQuery<TRow>,
): Promise<ExhaustiveReadResult<TRow>> {
  return fetchAllRows<TRow>((from, to) => buildQuery().range(from, to));
}

export function chunkIds<TId>(ids: readonly TId[], chunkSize: number = EXHAUSTIVE_READ_ID_CHUNK_SIZE): TId[][] {
  const size = Math.max(1, Math.floor(chunkSize) || EXHAUSTIVE_READ_ID_CHUNK_SIZE);
  const chunks: TId[][] = [];
  for (let index = 0; index < ids.length; index += size) {
    chunks.push(ids.slice(index, index + size));
  }
  return chunks;
}

export async function fetchAllRowsInChunks<TRow, TId>(
  ids: readonly TId[],
  buildPage: (chunk: TId[], from: number, to: number) => PromiseLike<ExhaustiveReadResult<TRow>>,
): Promise<ExhaustiveReadResult<TRow>> {
  const rows: TRow[] = [];

  for (const chunk of chunkIds(ids)) {
    const { data, error } = await fetchAllRows<TRow>((from, to) => buildPage(chunk, from, to));
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
  }

  return { data: rows, error: null };
}
