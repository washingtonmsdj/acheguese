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

// Página do PostgREST: pedir 5000 de uma vez truncava em silêncio no teto
// do servidor e o território parcial era afirmado completo. Paginar até
// total_count provado, ou falhar — nunca devolver recorte como inteiro.
const CHILDREN_PAGE_SIZE = 1000;

function isNonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function assertProvenLocality(
  location: Location,
  cityId: string,
  type: LocationType,
  seenIds: Set<string>,
): void {
  if (
    !location ||
    !isNonBlank(location.id) ||
    !isNonBlank(location.name) ||
    !isNonBlank(location.slug) ||
    location.parent_id !== cityId ||
    location.type !== type ||
    location.status !== LocationStatus.ACTIVE ||
    seenIds.has(location.id)
  ) {
    throw new Error("TerritorialResolver: localidade malformada ou duplicada na leitura");
  }
  seenIds.add(location.id);
}

async function findAllChildren(cityId: string, type: LocationType): Promise<Location[]> {
  const locationRepository = createLocationRepository();
  const collected: Location[] = [];
  const seenIds = new Set<string>();
  let expectedTotal: number | null = null;

  for (let page = 1; ; page += 1) {
    const result = await locationRepository.findChildren(cityId, {
      type,
      status: LocationStatus.ACTIVE,
      page,
      page_size: CHILDREN_PAGE_SIZE,
    });

    if (
      !result ||
      !Array.isArray(result.locations) ||
      !Number.isInteger(result.total_count) ||
      result.total_count < 0 ||
      result.locations.length > CHILDREN_PAGE_SIZE
    ) {
      throw new Error("TerritorialResolver: payload de filhos malformado");
    }
    if (expectedTotal === null) {
      expectedTotal = result.total_count;
    } else if (result.total_count !== expectedTotal) {
      throw new Error("TerritorialResolver: total_count inconsistente entre páginas");
    }
    if (collected.length + result.locations.length > expectedTotal) {
      throw new Error("TerritorialResolver: páginas excedem o total_count provado");
    }
    if (result.locations.length === 0 && collected.length < expectedTotal) {
      throw new Error("TerritorialResolver: leitura truncada antes do total_count");
    }

    for (const location of result.locations) {
      assertProvenLocality(location, cityId, type, seenIds);
      collected.push(location);
    }
    if (collected.length === expectedTotal) {
      return collected;
    }
  }
}

export async function findSelectableLocalities(cityId: string): Promise<Location[]> {
  if (!isNonBlank(cityId)) {
    // Sem cidade provada não existe "nenhuma localidade": é erro do chamador,
    // não vazio legítimo (o repositório devolveria [] para id inválido).
    throw new Error("TerritorialResolver: cityId não provado");
  }

  const neighborhoods = await findAllChildren(cityId, LocationType.NEIGHBORHOOD);
  if (neighborhoods.length > 0) {
    return neighborhoods;
  }

  return findAllChildren(cityId, LocationType.DISTRICT);
}

function assertProvenState(stateLocation: Location, requestedState: string): void {
  if (
    !isNonBlank(stateLocation.id) ||
    !isNonBlank(stateLocation.name) ||
    !isNonBlank(stateLocation.slug) ||
    stateLocation.geographic_path !== `/br/${stateLocation.slug}` ||
    (stateLocation.slug !== slugifyTerritory(requestedState) &&
      slugifyTerritory(stateLocation.name) !== slugifyTerritory(requestedState))
  ) {
    throw new Error("TerritorialResolver: estado retornado não prova o solicitado");
  }
}

function assertProvenCity(
  cityLocation: Location,
  stateLocation: Location,
  normalizedCity: string,
): void {
  if (
    !isNonBlank(cityLocation.id) ||
    !isNonBlank(cityLocation.name) ||
    cityLocation.id === stateLocation.id ||
    cityLocation.parent_id !== stateLocation.id ||
    cityLocation.slug !== normalizedCity ||
    cityLocation.geographic_path !== `/br/${stateLocation.slug}/${normalizedCity}`
  ) {
    throw new Error("TerritorialResolver: cidade retornada não prova a solicitada");
  }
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
  // Erro de leitura propaga: null significa só "território provadamente
  // ausente/inativo", nunca falha de banco disfarçada de não-encontrado.
  if (!isNonBlank(state) || !isNonBlank(city)) {
    return null;
  }
  const normalizedState = slugifyTerritory(state);
  const normalizedCity = slugifyTerritory(city);
  if (!normalizedState || !normalizedCity) {
    return null;
  }

  const locationRepository = createLocationRepository();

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
  assertProvenState(stateLocation, state);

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
  assertProvenCity(cityLocation, stateLocation, normalizedCity);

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
  const normalizedNeighborhood = isNonBlank(neighborhood)
    ? slugifyTerritory(neighborhood)
    : "";
  if (!normalizedNeighborhood) {
    return null;
  }

  const cityResolution = await resolveCityToLocationIds(state, city);
  if (!cityResolution) {
    return null;
  }

  const localities = await findSelectableLocalities(cityResolution.cityId);
  const matches = localities.filter(
    (location) => slugifyTerritory(location.name) === normalizedNeighborhood,
  );

  if (matches.length === 0) {
    logger.warn("TerritorialResolver: Bairro nao encontrado na cidade", {
      state,
      city,
      neighborhood,
    });
    return null;
  }
  if (matches.length > 1) {
    // Nome ambíguo não prova território: devolver o primeiro afirmaria um
    // bairro sem prova. Erro explícito, nunca chute.
    throw new Error("TerritorialResolver: bairro ambíguo na cidade");
  }

  return matches[0].id;
}

export async function validateLocationInCity(
  locationId: string,
  state: string,
  city: string,
): Promise<boolean> {
  if (!isNonBlank(locationId)) {
    return false;
  }

  // Erro de leitura propaga: false afirma "fora da cidade" e só pode sair
  // de leitura provada, nunca de falha de banco.
  const cityResolution = await resolveCityToLocationIds(state, city);
  if (!cityResolution) {
    return false;
  }

  if (locationId === cityResolution.cityId) {
    return true;
  }

  return cityResolution.localityIds.includes(locationId);
}

