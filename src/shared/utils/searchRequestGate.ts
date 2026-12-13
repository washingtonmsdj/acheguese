/**
 * Portão de requisição mais recente para buscas assíncronas com
 * debounce (geocoding do MapSearchControl, disponibilidade de
 * identificador, autocomplete de menções do Q&A, fetch de entidades
 * por viewport do mapa, busca inteligente da BuscarPage via
 * `useAISearch`, e qualquer busca manual fora do React Query).
 *
 * Sem portão, a busca de um termo anterior — rede mais lenta — pode
 * resolver depois da busca do termo atual e sobrescrever o estado:
 * o usuário vê (e pode selecionar) resultado de outro termo. O mesmo
 * vale para limpar/resetar/desmontar com busca em voo: a resposta
 * tardia repovoava o estado e apagava o `loading` da busca nova.
 *
 * Uso: `const token = gate.begin()` antes de aguardar; ao resolver,
 * só aplicar se `gate.isCurrent(token)`. `invalidate()` torna toda
 * requisição em voo obsoleta (limpar, resetar, desmontar).
 */
export interface SearchRequestGate {
  begin(): number;
  isCurrent(token: number): boolean;
  invalidate(): void;
}

export function createSearchRequestGate(): SearchRequestGate {
  let current = 0;
  return {
    begin() {
      current += 1;
      return current;
    },
    isCurrent(token: number) {
      return token > 0 && token === current;
    },
    invalidate() {
      current += 1;
    },
  };
}
