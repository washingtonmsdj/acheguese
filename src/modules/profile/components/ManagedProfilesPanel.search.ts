import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";
import type { Profile } from "@/core/profiles/services/multi-profile/types";
import { getProfileTypeLabel } from "@/core/profiles/utils/profileDomainRules";

export type SearchableManagedProfile = Pick<
  Profile,
  | "display_name"
  | "handle"
  | "short_bio"
  | "bio"
  | "neighborhood"
  | "city"
  | "profile_type"
>;

/**
 * Busca de perfis gerenciados sobre o SSOT `matchesNearbySearch`:
 * acento/caixa dobrados dos dois lados e multi-termo AND entre campos
 * em qualquer ordem ("cristovao sebastiao" acha Sebastião Conceição de
 * São Cristóvão), incluindo o rótulo exibido do tipo de perfil.
 * Consulta vazia/só espaços não filtra; termo impesquisável ("%%%",
 * "___") não casa nada — nunca volta a lista toda como resultado.
 */
export function matchesManagedProfileSearch(
  profile: SearchableManagedProfile,
  query: string,
): boolean {
  const searchableText = [
    profile.display_name,
    profile.handle,
    profile.short_bio,
    profile.bio,
    profile.neighborhood,
    profile.city,
    getProfileTypeLabel(profile),
  ]
    .filter(Boolean)
    .join(" ");

  return matchesNearbySearch(searchableText, query);
}
