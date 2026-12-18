import {
  getRegisteredMessagingProviderIds,
  type MessagingProviderId,
} from "@/core/messaging";
import {
  isPlatformCapabilityEnabled,
  isProductModuleEnabled,
} from "@/shared/config/lifecycleRegistry";

/**
 * Mapa provider -> módulo do produto (lifecycle). Não é a lista de
 * providers existentes: essa autoridade é o registry
 * (`getRegisteredMessagingProviderIds`, hoje só `business` no MVP).
 * Este arquivo só aplica o filtro de lifecycle sobre os registrados.
 */
const PROVIDER_PRODUCT_MODULE: Record<
  MessagingProviderId,
  "business" | "classifieds" | "community"
> = {
  business: "business",
  classifieds: "classifieds",
  community: "community",
};

export function getActiveMessagingProviderIds(): MessagingProviderId[] {
  if (!isPlatformCapabilityEnabled("messaging")) return [];

  return getRegisteredMessagingProviderIds().filter((providerId) => {
    const productModule = PROVIDER_PRODUCT_MODULE[providerId];
    return isProductModuleEnabled(productModule);
  });
}
