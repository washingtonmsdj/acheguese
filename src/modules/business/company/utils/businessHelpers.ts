/**
 * Business Helpers - Funções utilitárias para lógica de negócio
 * 
 * SSOT: Funções reutilizáveis para lógica de empresa
 * Sem gambiarras: Funções puras e testáveis
 *
 * "Aberto agora" NÃO mora aqui: a regra única é
 * core/business/utils/openingHoursHelpers (resolveOpenNow/isOpenNow).
 * A cópia local isCurrentlyOpen (sem overnight, desconhecido =
 * fechado) era código morto e foi removida na onda 20.
 */

type AddressLike = {
  street?: unknown;
  number?: unknown;
  complement?: unknown;
};

type LocationLike = {
  full_name?: unknown;
  name?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Extrai texto de endereço
 */
export function getAddressText(address: unknown, businessAddress?: string | null): string | null {
  if (!address) return businessAddress || null;
  
  if (isRecord(address)) {
    const addressRecord = address as AddressLike;
    return [addressRecord.street, addressRecord.number, addressRecord.complement]
      .filter(Boolean)
      .join(", ");
  }
  
  return (typeof address === "string" ? address : businessAddress) || null;
}

/**
 * Extrai texto de localização
 */
export function getLocationText(
  location: unknown,
  businessCity?: string | null,
  businessState?: string | null,
): string | null {
  if (!location) {
    if (businessCity && businessState) {
      return `${businessCity} - ${businessState}`;
    }

    return businessCity || businessState || null;
  }

  if (!isRecord(location)) {
    return null;
  }

  const locationRecord = location as LocationLike;
  return (
    (typeof locationRecord.full_name === "string" ? locationRecord.full_name : null)
    || (typeof locationRecord.name === "string" ? locationRecord.name : null)
    || null
  );
}
