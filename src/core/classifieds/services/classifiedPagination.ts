import { CLASSIFIED_QUERY_LIMITS } from "../constants/query-limits";

/**
 * Onda 33 — portao de limite das consultas de classificados.
 *
 * searchClassifieds e getRecentClassifieds passavam o limit cru do
 * chamador pro .limit(): NaN virava limit invalido (erro cru do
 * PostgREST), negativo idem, e gigante baixava sem teto — o modulo
 * nem declarava o contrato (agora em CLASSIFIED_QUERY_LIMITS).
 *
 * Juiz unico da fronteira de leitura: so numero finito conta;
 * ausente/nao-finito volta pro padrao declarado do metodo;
 * fracionario trunca; resultado em [1, MAX_LIMIT]. Mesmo desenho do
 * normalizeVagaQueryLimit da onda 32 (jobs) e do normalizeLimit das
 * consultas de mapa do proprio modulo.
 */
export function normalizeClassifiedQueryLimit(
  value: number | undefined | null,
  fallback: number,
): number {
  if (value == null || typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.min(CLASSIFIED_QUERY_LIMITS.MAX_LIMIT, Math.trunc(value)));
}
