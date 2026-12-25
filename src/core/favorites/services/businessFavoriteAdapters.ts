import {
  resolveBusinessDataIdFromProfileId,
  resolveBusinessProfileIdsFromDataIds,
} from "@/core/business/services/businessIdentity.read";

/**
 * Adaptadores de identidade de favoritos: delegam a fonte unica em
 * `core/business` (businessIdentity.read, onda 18). Favoritos nao le
 * `business_data` direto; nomes/contratos preservados p/ os chamadores.
 */
export async function resolveBusinessDataIdFromProfile(
  businessProfileId: string,
): Promise<string | null> {
  return resolveBusinessDataIdFromProfileId(businessProfileId);
}

export async function resolveBusinessProfileIdsByDataIds(
  businessDataIds: string[],
): Promise<string[]> {
  // Favoritos: duplicados fora (onda 286). A SSOT preserva ordem e
  // duplicatas da entrada; a deduplicacao e semantica deste adaptador.
  return resolveBusinessProfileIdsFromDataIds([...new Set(businessDataIds)]);
}
