import { JOB_QUERY_LIMITS } from "../constants/query-limits";

/**
 * Onda 32 — portao de paginacao das listagens de vagas.
 *
 * O modulo sempre declarou o contrato em JOB_QUERY_LIMITS
 * (DEFAULT_LIMIT 20, MAX_LIMIT 100), mas nenhum metodo o aplicava:
 * getVagas montava o .range() com limit/offset crus do chamador e as
 * listas simples (urgentes, destaque, relacionadas, por empresa)
 * passavam o limit cru pro .limit(). NaN virava range/limit invalido
 * (erro cru do PostgREST), negativo idem, e gigante baixava sem teto
 * — o MAX_LIMIT declarado era letra morta e a pagina calculada do
 * resultado (page/hasMore) herdava a sujeira.
 *
 * Juiz unico da fronteira de leitura: so numero finito conta;
 * ausente/nao-finito volta pro padrao declarado do metodo;
 * fracionario trunca; limit fica em [1, MAX_LIMIT] e offset em
 * [0, infinito). Precedente da casa: normalizeLimit das consultas de
 * mapa de classificados e os portoes de paginacao da educacao.
 */
export function normalizeVagaQueryLimit(
  value: number | undefined | null,
  fallback: number,
): number {
  if (value == null || typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.min(JOB_QUERY_LIMITS.MAX_LIMIT, Math.trunc(value)));
}

export function normalizeVagaQueryOffset(value: number | undefined | null): number {
  if (value == null || typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.trunc(value));
}
