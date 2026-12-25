import type { Business } from "@/core/business/types/Business";

/** Um endereço só: o mesmo que a tela mostra decide se ainda falta informar. */
export function resolveOverviewAddress(
  business: Pick<Business, "business_address" | "address">,
): string | null {
  const direct = business.business_address?.trim();
  if (direct) return direct;
  const street = business.address?.street?.trim();
  if (!street) return null;
  const number = business.address?.number?.trim();
  return number ? `${street}, ${number}` : street;
}
