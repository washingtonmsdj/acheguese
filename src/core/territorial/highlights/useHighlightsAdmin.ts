/**
 * useHighlightsAdmin
 *
 * Hook de gestão de destaques para uso exclusivo no admin.
 * Inclui listagem completa (inativos/expirados) e mutations com invalidação.
 * Erro de leitura é exposto (erro ≠ vazio) e falha de mutation sem
 * superfície própria (ativar/remover/reordenar) avisa via toast e
 * ressincroniza a lista com o estado real.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { territorialHighlightService } from './TerritorialHighlightService';
import { getFriendlyErrorMessage } from '@/shared/utils/friendlyError';
import { isProvenHighlightQuery } from './highlightProof';
import type {
  HighlightQuery,
  CreateHighlightInput,
  HighlightStatus,
} from './types';

const QK = (q: HighlightQuery) =>
  ['admin', 'highlights', q.territory_type, q.territory_ref_id] as const;

export function useHighlightsAdmin(query: HighlightQuery, enabled = true) {
  const qc = useQueryClient();

  const list = useQuery({
    queryKey: QK(query),
    queryFn: () => territorialHighlightService.listAllForTerritory(query),
    // Território sem prova (ex.: nenhum selecionado) não consulta:
    // ref vazio nunca lista destaques de todos os territórios.
    enabled: enabled && isProvenHighlightQuery(query),
    staleTime: 0, // admin sempre fresco
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: QK(query) });

  const create = useMutation({
    mutationFn: (input: CreateHighlightInput) =>
      territorialHighlightService.createHighlight(input),
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<CreateHighlightInput> }) =>
      territorialHighlightService.updateHighlight(id, input),
    onSuccess: invalidate,
  });

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: HighlightStatus }) =>
      territorialHighlightService.setHighlightStatus(id, status),
    onSuccess: invalidate,
    onError: (error) => {
      toast.error(getFriendlyErrorMessage(error, 'Erro ao alterar o status do destaque'));
      invalidate();
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => territorialHighlightService.deleteHighlight(id),
    onSuccess: invalidate,
    onError: (error) => {
      toast.error(getFriendlyErrorMessage(error, 'Erro ao remover o destaque'));
      invalidate();
    },
  });

  const reorder = useMutation({
    mutationFn: (items: Array<{ id: string; position: number }>) =>
      territorialHighlightService.reorderHighlights(items),
    onSuccess: invalidate,
    onError: (error) => {
      // Reordenação é batch de updates: falha pode ser parcial — avisa e
      // recarrega a ordem real em vez de exibir a pretendida.
      toast.error(getFriendlyErrorMessage(error, 'Erro ao reordenar os destaques'));
      invalidate();
    },
  });

  return {
    highlights: list.data ?? [],
    hasData: list.data !== undefined,
    isLoading: list.isLoading,
    error: list.error,
    isError: list.isError,
    refetch: list.refetch,
    create,
    update,
    setStatus,
    remove,
    reorder,
  };
}
