import { ModuleKey } from "@/core/rollout/types";
import type {
  GroupAvailabilityResult,
  GroupSurfaceAvailabilityResult,
} from "./types";

const KNOWN_MODULE_KEYS: ReadonlySet<string> = new Set(Object.values(ModuleKey));

function isNonBlankString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidTotal(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/**
 * Agrega a disponibilidade de uma surface (varios modulos) para um grupo.
 *
 * "full" so e afirmado com cobertura completa e consistente: um resultado
 * por modulo pedido, todos do mesmo grupo, com o mesmo total de membros.
 * Resultado faltante (query em erro/carregando), duplicado, de outro
 * grupo/modulo ou com total divergente/invalido rebaixa para "partial"
 * (quando ha membro ativo comprovado) — nunca vira cobertura total falsa.
 */
export function aggregateGroupSurfaceAvailability(
  groupId: string,
  moduleKeys: readonly ModuleKey[],
  results: readonly GroupAvailabilityResult[],
): GroupSurfaceAvailabilityResult {
  const uniqueModuleKeys = [
    ...new Set(
      (Array.isArray(moduleKeys) ? moduleKeys : []).filter((key) =>
        KNOWN_MODULE_KEYS.has(key),
      ),
    ),
  ];
  const requested = new Set<string>(uniqueModuleKeys);

  const matching: GroupAvailabilityResult[] = [];
  const seenModules = new Set<string>();
  let coverageComplete =
    isNonBlankString(groupId) && uniqueModuleKeys.length > 0;

  for (const result of Array.isArray(results) ? results : []) {
    if (
      !result ||
      result.group_id !== groupId ||
      !requested.has(result.module_key) ||
      seenModules.has(result.module_key)
    ) {
      coverageComplete = false;
      continue;
    }
    seenModules.add(result.module_key);
    matching.push(result);
  }
  if (seenModules.size !== uniqueModuleKeys.length) {
    coverageComplete = false;
  }

  const activeMemberIds = [
    ...new Set(
      matching.flatMap((result) =>
        (Array.isArray(result.active_member_ids)
          ? result.active_member_ids
          : []
        ).filter(isNonBlankString),
      ),
    ),
  ];

  const totals = matching.map((result) => result.total_active_members);
  const totalsConsistent =
    totals.every(isValidTotal) && new Set(totals).size <= 1;
  const totalActiveMembers = Math.max(
    activeMemberIds.length,
    ...totals.filter(isValidTotal),
    0,
  );
  const activeModuleMembers = activeMemberIds.length;

  const availability =
    activeModuleMembers === 0
      ? "none"
      : coverageComplete &&
          totalsConsistent &&
          totalActiveMembers > 0 &&
          activeModuleMembers >= totalActiveMembers
        ? "full"
        : "partial";

  return {
    group_id: groupId,
    module_keys: uniqueModuleKeys,
    availability,
    active_member_ids: activeMemberIds,
    total_active_members: totalActiveMembers,
    active_module_members: activeModuleMembers,
  };
}
