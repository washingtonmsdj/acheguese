/**
 * Politica de ordenacao ao buscar na vitrine de gastronomia.
 *
 * A sugestao automatica "mais proximo" so vale na transicao de busca
 * vazia para busca ativa e apenas sobre o padrao (relevancia). Ela nunca
 * sobrescreve uma escolha explicita do usuario nem se repete a cada
 * tecla digitada: quem voltou para "Relevancia" durante a busca continua
 * em relevancia enquanto refina o termo.
 */

import type { BusinessSortKey } from '@/modules/business/gastronomy/hooks/useGastronomyBusinessSort';

export interface SearchSortPolicyInput {
  previousSearchQuery: string;
  nextSearchQuery: string;
  currentSort: BusinessSortKey;
  userChoseSort: boolean;
}

export function resolveSortOnSearchChange(
  input: SearchSortPolicyInput,
): BusinessSortKey {
  const { previousSearchQuery, nextSearchQuery, currentSort, userChoseSort } =
    input;

  if (userChoseSort) {
    return currentSort;
  }

  const searchJustStarted =
    previousSearchQuery.trim() === '' && nextSearchQuery.trim() !== '';

  if (searchJustStarted && currentSort === 'relevance') {
    return 'nearest';
  }

  return currentSort;
}
