import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";
import type { AdminMapGovernanceHotspot } from "@/core/admin/services/AdminMapGovernanceService";

type HotspotSearchFields = Pick<
  AdminMapGovernanceHotspot,
  | "name"
  | "scope"
  | "issueLabel"
  | "geographicPath"
  | "anchorCityName"
  | "coordinatesSource"
>;

/**
 * Busca de hotspots do AdminMapa no SSOT de busca (sem acento,
 * multi-termo AND entre campos). Sem termo lista tudo; termo
 * impesquisável ("%%%") não casa nada — nunca lista tudo.
 */
export function matchesHotspotSearch(
  hotspot: HotspotSearchFields,
  search: string,
): boolean {
  const searchableText = [
    hotspot.name,
    hotspot.scope,
    hotspot.issueLabel,
    hotspot.geographicPath,
    hotspot.anchorCityName,
    hotspot.coordinatesSource,
  ]
    .filter(Boolean)
    .join(" ");
  return matchesNearbySearch(searchableText, search);
}
