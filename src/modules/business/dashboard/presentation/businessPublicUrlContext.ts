import type { Business } from "@/core/business/types";

/**
 * Dados para montar o link público, ou `null` quando a página pública não
 * existe: só empresa `active` provada, com id, slug e caminho territorial.
 */
export function getProvenPublicUrlContext(
  business:
    | Pick<Business, "id" | "slug" | "status" | "is_premium" | "geographic_path">
    | null
    | undefined,
) {
  if (
    business?.status !== "active" ||
    !business.id ||
    !business.slug ||
    !business.geographic_path
  ) {
    return null;
  }
  return {
    id: business.id,
    slug: business.slug,
    is_premium: business.is_premium,
    geographic_path: business.geographic_path,
  };
}
