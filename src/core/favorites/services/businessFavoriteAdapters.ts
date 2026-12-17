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
  return resolveBusinessProfileIdsFromDataIds(businessDataIds);
}
