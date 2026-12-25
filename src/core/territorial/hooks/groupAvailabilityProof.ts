/**
 * Prova compartilhada dos hooks de disponibilidade territorial.
 *
 * Disponibilidade de grupo só é afirmada com resultado provado:
 * entrada válida (grupo/módulo reais) e resposta do service que
 * corresponde exatamente ao pedido. Carga, erro ou resposta
 * divergente são "desconhecido" — nunca `none` nem lista vazia
 * (erro ≠ vazio; território não provado não vira indisponível).
 */
import { ModuleKey } from "@/core/rollout/types";
import type { GroupAvailabilityResult } from "../types";

const MODULE_KEYS = new Set<string>(Object.values(ModuleKey));
const AVAILABILITIES = new Set(["full", "partial", "none"]);

/** Id de grupo utilizável: string não vazia, sem sentinela textual. */
export function isProvenGroupId(
  groupId: string | null | undefined,
): groupId is string {
  if (typeof groupId !== "string") return false;
  const trimmed = groupId.trim();
  return (
    trimmed.length > 0 &&
    trimmed === groupId &&
    trimmed !== "undefined" &&
    trimmed !== "null"
  );
}

/** Chave de módulo do SSOT de rollout, nunca string inventada. */
export function isProvenModuleKey(
  moduleKey: ModuleKey | null | undefined,
): moduleKey is ModuleKey {
  return typeof moduleKey === "string" && MODULE_KEYS.has(moduleKey);
}

function isProvenMemberIds(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  const seen = new Set<string>();
  for (const id of value) {
    if (!isProvenGroupId(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

/**
 * Resultado só prova disponibilidade se for do grupo/módulo pedidos,
 * com availability do contrato e membros ativos íntegros. Contagens
 * precisam fechar com a lista: `active_module_members` é o tamanho
 * de `active_member_ids` e nunca excede `total_active_members`.
 */
export function isProvenGroupAvailabilityResult(
  result: GroupAvailabilityResult | undefined,
  groupId: string,
  moduleKey: ModuleKey,
): result is GroupAvailabilityResult {
  if (!result || typeof result !== "object") return false;
  if (result.group_id !== groupId || result.module_key !== moduleKey) {
    return false;
  }
  if (!AVAILABILITIES.has(result.availability)) return false;
  if (!isProvenMemberIds(result.active_member_ids)) return false;
  const { total_active_members: total, active_module_members: active } =
    result;
  if (!Number.isInteger(total) || total < 0) return false;
  if (!Number.isInteger(active) || active !== result.active_member_ids.length) {
    return false;
  }
  if (active > total) return false;
  // Availability precisa fechar com as contagens provadas.
  if (active === 0) return result.availability === "none";
  if (active >= total) return result.availability === "full";
  return result.availability === "partial";
}
