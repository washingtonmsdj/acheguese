/**
 * Re-export do portão compartilhado — a implementação vive em
 * `@/shared/utils/searchRequestGate` (onda 11 generalizou o portão
 * da onda 10 pra outras buscas com debounce fora do mapa).
 */
export {
  createSearchRequestGate,
  type SearchRequestGate,
} from '@/shared/utils/searchRequestGate';
