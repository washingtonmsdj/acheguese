import { TERRITORY_CONFIG } from "../config/territory";
import {
  TERRITORY_RESOLVE_STATUS,
  useResolvedTerritory,
  type ResolvedTerritory,
} from "./useResolveTerritoryFromUrl";

/**
 * Território que está no ar, para módulos abertos sem território na URL
 * (/empresas, /mapa). Eles não podem depender do GPS nem da cidade inteira:
 * quem abre de fora do território veria uma lista vazia.
 */
export function useLaunchTerritory({ enabled = true } = {}): {
  resolved: ResolvedTerritory;
  isLoading: boolean;
  isError: boolean;
} {
  const { status, resolved } = useResolvedTerritory({
    country: TERRITORY_CONFIG.defaultCountry,
    state: TERRITORY_CONFIG.launch.state,
    city: TERRITORY_CONFIG.launch.city,
    territorySlug: TERRITORY_CONFIG.launch.community.slug,
    enabled,
  });
  const isLoading =
    enabled &&
    (status === TERRITORY_RESOLVE_STATUS.IDLE ||
      status === TERRITORY_RESOLVE_STATUS.LOADING);

  return {
    resolved: enabled ? resolved : null,
    isLoading,
    isError: enabled && !isLoading && !resolved,
  };
}
