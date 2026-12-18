import type { Business } from "@/core/business/types/Business";

export interface BusinessLocationAddress {
  street: string;
  number: string;
  complement: string;
  postal_code: string;
  neighborhood: string;
  city: string;
  state: string;
  latitude?: number;
  longitude?: number;
}

/**
 * Estado inicial do formulário de Localização a partir do read model.
 * Bairro/cidade/UF vêm dos campos derivados business_* (metadata), nunca
 * do nome do território: território não é bairro declarado da empresa.
 */
export function businessLocationInitialAddress(
  business: Pick<
    Business,
    | "address"
    | "business_zip"
    | "business_neighborhood"
    | "business_city"
    | "business_state"
  >,
): BusinessLocationAddress {
  return {
    street: business.address?.street ?? "",
    number: business.address?.number ?? "",
    complement: business.address?.complement ?? "",
    postal_code: business.address?.postal_code ?? business.business_zip ?? "",
    neighborhood: business.business_neighborhood ?? "",
    city: business.business_city ?? "",
    state: business.business_state ?? "",
    latitude: business.address?.latitude ?? undefined,
    longitude: business.address?.longitude ?? undefined,
  };
}
