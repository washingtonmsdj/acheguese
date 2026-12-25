/**
 * useGroupAvailability
 *
 * Hook React que resolve a disponibilidade de um módulo para um grupo territorial.
 *
 * Retorna:
 *   - availability: 'full' | 'partial' | 'none' provado, ou undefined
 *     enquanto carrega, em erro ou sem grupo/módulo válido (desconhecido
 *     nunca é afirmado como 'none')
 *   - active_member_ids: IDs provados dos membros com rollout ativo,
 *     ou undefined quando desconhecido (nunca [] por falha de leitura)
 *   - result: resultado provado ou null (nunca resultado fabricado)
 *   - isLoading / isError
 *
 * Uso: dentro de TerritorialLayout quando resolved.kind === 'group'
 */

import { useQuery } from '@tanstack/react-query';
import { groupAvailabilityService } from '../GroupAvailabilityService';
import type { ModuleKey } from '@/core/rollout/types';
import {
  isProvenGroupAvailabilityResult,
  isProvenGroupId,
  isProvenModuleKey,
} from './groupAvailabilityProof';

export function useGroupAvailability(
  groupId: string | null | undefined,
  moduleKey: ModuleKey | null | undefined,
) {
  // Sem grupo não há disponibilidade a provar (não aplicável, não erro).
  const hasInput = groupId != null;
  const provenInput = isProvenGroupId(groupId) && isProvenModuleKey(moduleKey);
  const enabled = provenInput;

  const query = useQuery({
    queryKey: ['group-availability', groupId, moduleKey],
    queryFn: () =>
      groupAvailabilityService.getGroupModuleAvailability(groupId!, moduleKey!),
    enabled,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  const result =
    provenInput &&
    isProvenGroupAvailabilityResult(query.data, groupId, moduleKey)
      ? query.data
      : null;
  // Entrada presente mas inválida, falha de leitura ou resposta que não
  // prova o pedido são erro explícito — nunca disponibilidade afirmada.
  const isError =
    (hasInput && !provenInput) ||
    query.isError ||
    (provenInput && query.isSuccess && result === null);

  return {
    availability: result?.availability,
    active_member_ids: result?.active_member_ids,
    result,
    isLoading: query.isLoading && enabled,
    isError,
  };
}
