/**
 * Ordenacao no cliente exige o conjunto inteiro.
 *
 * A listagem pagina no servidor por relevancia (premium + rating) e a
 * ordenacao escolhida (mais proximo, melhor avaliado, mais rapido, menor
 * taxa) e aplicada no cliente sobre os restaurantes carregados. Sem
 * esgotar as paginas, "menor taxa" so reordenava os 12 primeiros por
 * relevancia: o restaurante mais barato fora da primeira pagina ficava
 * invisivel ate o "carregar mais" — ordenacao falsa.
 *
 * Relevancia e a propria ordem do servidor, entao pagina normalmente.
 * Nas demais ordenacoes, busca as paginas seguintes ate esgotar; erro
 * ao buscar a pagina seguinte interrompe (sem loop de retry) e o que ja
 * foi carregado continua ordenado e visivel. Trocar a ordenacao libera
 * uma nova tentativa.
 */

import { useEffect, useRef, useState } from 'react';
import type { BusinessSortKey } from '@/modules/business/gastronomy/hooks/useGastronomyBusinessSort';

interface FetchNextPageResult {
  isFetchNextPageError?: boolean;
}

interface UseExhaustPagesForSortParams {
  sortBy: BusinessSortKey;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<FetchNextPageResult> | FetchNextPageResult;
}

export function useExhaustPagesForSort(params: UseExhaustPagesForSortParams) {
  const { sortBy, hasNextPage, isFetchingNextPage, fetchNextPage } = params;
  const [stoppedForSort, setStoppedForSort] = useState<BusinessSortKey | null>(null);
  const fetchNextPageRef = useRef(fetchNextPage);
  fetchNextPageRef.current = fetchNextPage;

  useEffect(() => {
    if (sortBy === 'relevance' || stoppedForSort === sortBy) {
      return;
    }
    if (!hasNextPage || isFetchingNextPage) {
      return;
    }
    // Sem cleanup de cancelamento: isFetchingNextPage vira true logo apos
    // o disparo e o resultado (erro) precisa ser ouvido mesmo assim.
    Promise.resolve(fetchNextPageRef.current())
      .then((result) => {
        if (result?.isFetchNextPageError) {
          setStoppedForSort(sortBy);
        }
      })
      .catch(() => {
        setStoppedForSort(sortBy);
      });
  }, [sortBy, hasNextPage, isFetchingNextPage, stoppedForSort]);
}
