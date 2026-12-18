/**
 * Contrato de limite das consultas de classificados (onda 33).
 *
 * Ate a onda 32 o modulo de consultas nao declarava contrato nenhum:
 * searchClassifieds usava `options.limit ?? 20` cru e
 * getRecentClassifieds(limit = 10) passava o valor cru pro .limit()
 * (o PUBLIC_READ_LIMITS e de mapa/espacial, nao deste modulo).
 *
 * Os padroes 20/10 sao os que o codigo ja usava. O teto MAX_LIMIT 100
 * e o reuso declarado do teto do dominio de classificados
 * (JOB_QUERY_LIMITS.MAX_LIMIT, src/core/classifieds/jobs/constants/
 * query-limits.ts, aplicado na onda 32) — nenhum numero novo.
 */
export const CLASSIFIED_QUERY_LIMITS = {
  SEARCH_DEFAULT_LIMIT: 20,
  RECENT_DEFAULT_LIMIT: 10,
  RELATED_DEFAULT_LIMIT: 4,
  MAX_LIMIT: 100,
} as const;
