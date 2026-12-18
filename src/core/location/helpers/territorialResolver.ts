import { createLocationRepository } from "@/core/location/repositories/createLocationRepository";
import { LocationStatus, LocationType, type Location } from "@/core/location/types";
import { logger } from "@/shared/utils/logger";
import { slugifyTerritory } from "@/shared/utils/slugify";

export interface CityResolution {
  cityId: string;
  cityName: string;
  stateId: string;
  stateName: string;
  localityIds: string[];
  districtIds: string[];
}

export async function findSelectableLocalities(cityId: string): Promise<Location[]> {
  const locationRepository = createLocationRepository();
  const neighborhoods = await locationRepository.findChildren(cityId, {
    type: LocationType.NEIGHBORHOOD,
    status: LocationStatus.ACTIVE,
    page: 1,
    page_size: 5000,
  });

  if (neighborhoods.locations.length > 0) {
    return neighborhoods.locations;
  }

  const districts = await locationRepository.findChildren(cityId, {
    type: LocationType.DISTRICT,
    status: LocationStatus.ACTIVE,
    page: 1,
    page_size: 5000,
  });

  return districts.locations;
}

/**
 * Contrato (onda 290B): `null` significa SOMENTE território inexistente ou
 * inativo. Falha de infraestrutura (rede/RLS/repositório) PROPAGA como erro —
 * engolir como `null` fazia o consumidor afirmar "cidade/bairro não existe"
 * ou exibir vazio quando a verdade era "não consegui consultar" (erro != vazio).
 */
export async function resolveCityToLocationIds(
  state: string,
  city: string,
): Promise<CityResolution | null> {
  const locationRepository = createLocationRepository();
  const normalizedState = slugifyTerritory(state);
  const normalizedCity = slugifyTerritory(city);

  // O caminho territorial é único e indexado. O resolver não deve carregar
  // a árvore nacional inteira para localizar uma UF.
  let stateLocation = await locationRepository.findByPath(`/br/${normalizedState}`);
  if (
    !stateLocation &&
    locationRepository.findActiveStateByName &&
    state.trim().length > 2
  ) {
    stateLocation = await locationRepository.findActiveStateByName(state);
  }

  if (
    !stateLocation ||
    stateLocation.type !== LocationType.STATE ||
    stateLocation.status !== LocationStatus.ACTIVE
  ) {
    logger.warn("TerritorialResolver: Estado nao encontrado", { state });
    return null;
  }

  const cityLocation = await locationRepository.findByPath(
    `/br/${stateLocation.slug}/${normalizedCity}`,
  );

  if (
    !cityLocation ||
    cityLocation.type !== LocationType.CITY ||
    cityLocation.status !== LocationStatus.ACTIVE
  ) {
    logger.warn("TerritorialResolver: Cidade nao encontrada", { state, city });
    return null;
  }

  const selectableLocalities = await findSelectableLocalities(cityLocation.id);
  const localityIds = selectableLocalities.map((locality) => locality.id);

  return {
    cityId: cityLocation.id,
    cityName: cityLocation.name,
    stateId: stateLocation.id,
    stateName: stateLocation.name,
    localityIds,
    districtIds: localityIds,
  };
}

export async function resolveNeighborhoodInCity(
  state: string,
  city: string,
  neighborhood: string,
): Promise<string | null> {
  const cityResolution = await resolveCityToLocationIds(state, city);
  if (!cityResolution) {
    return null;
  }

  const localities = await findSelectableLocalities(cityResolution.cityId);
  const normalizedNeighborhood = neighborhood.trim().toLowerCase();
  const localityLocation = localities.find(
    (location) => location.name?.trim().toLowerCase() === normalizedNeighborhood,
  );

  if (!localityLocation) {
    logger.warn("TerritorialResolver: Bairro nao encontrado na cidade", {
      state,
      city,
      neighborhood,
    });
    return null;
  }

  return localityLocation.id;
}

