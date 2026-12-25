/**
 * useGroupSurfaceAvailability
 *
 * Disponibilidade agregada de uma surface (vários módulos donos) num
 * grupo territorial. O agregado só é afirmado quando TODAS as leituras
 * provam o pedido: resultado parcial (um módulo falhou) subestima
 * membros/disponibilidade, então carga/erro/divergência são
 * "desconhecido" (availability/active_member_ids undefined, result
 * null, isError) — nunca 'none' nem lista vazia por falha.
 */
import { useQueries } from "@tanstack/react-query";
import { groupAvailabilityService } from "../GroupAvailabilityService";
import { aggregateGroupSurfaceAvailability } from "../groupSurfaceAvailability";
import type { ModuleKey } from "@/core/rollout/types";
import {
  isProvenGroupAvailabilityResult,
  isProvenGroupId,
  isProvenModuleKey,
} from "./groupAvailabilityProof";

export function useGroupSurfaceAvailability(
  groupId: string | null | undefined,
  moduleKeys: readonly ModuleKey[],
) {
  const uniqueModuleKeys = [...new Set(moduleKeys)];
  // Sem grupo ou sem módulo dono não há o que provar (não aplicável).
  const hasInput = groupId != null && uniqueModuleKeys.length > 0;
  const provenInput =
    isProvenGroupId(groupId) &&
    uniqueModuleKeys.length > 0 &&
    uniqueModuleKeys.every(isProvenModuleKey);
  const enabled = provenInput;

  const queries = useQueries({
    queries: uniqueModuleKeys.map((moduleKey) => ({
      queryKey: ["group-availability", groupId, moduleKey],
      queryFn: () =>
        groupAvailabilityService.getGroupModuleAvailability(groupId!, moduleKey),
      enabled,
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
    })),
  });

  const isLoading = enabled && queries.some((query) => query.isLoading);
  const provenResults =
    provenInput &&
    queries.every((query, index) =>
      isProvenGroupAvailabilityResult(
        query.data,
        groupId,
        uniqueModuleKeys[index],
      ),
    )
      ? queries.map((query) => query.data!)
      : null;
  const result = provenResults
    ? aggregateGroupSurfaceAvailability(groupId!, uniqueModuleKeys, provenResults)
    : null;
  const isError =
    (hasInput && !provenInput) ||
    (enabled &&
      (queries.some((query) => query.isError) ||
        (queries.every((query) => query.isSuccess) && result === null)));

  return {
    availability: result?.availability,
    active_member_ids: result?.active_member_ids,
    result,
    isLoading,
    isError,
  };
}
