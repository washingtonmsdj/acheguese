import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, ChevronDown, LocateFixed, MapPin, Navigation, Search, Star, X } from "lucide-react";
import { useTerritorialContextOptional } from "@/core/routing/components/TerritorialLayout";
import { useLocationContext } from "@/core/location/hooks/useLocationContext";
import { useResolvedUserLocation } from "@/core/location/hooks/useResolvedUserLocation";
import { useTerritoryLabels } from "@/core/location/hooks/useTerritoryLabels";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import { MODULE_SLUGS, buildLocationModuleUrl, buildModuleTerritoryUrl } from "@/core/routing/utils/territoryUrls";
import { APP_MODULE_SLUGS, buildAppModulePath } from "@/shared/config/moduleSlugs";
import { useGeocoding } from "@/core/geospatial/hooks/useGeocoding";
import {
  BUSINESS_CATEGORY_OPTIONS,
  getBusinessCategoryLabel,
  type BusinessCategory,
} from "@/shared/taxonomy/businessCategories";
import { BusinessTile } from "@/core/business/components/BusinessTile";
import { getBusinessCategorySubject } from "@/shared/taxonomy/businessCategoryIdentity";
import { NearbyMiniMap } from "../components";
import { NearbyBusinessCta } from "../components/NearbyBusinessCta";
import {
  compareNearbyDistance,
  formatNearbyDistance,
} from "../utils/nearbyDistance";
import { resolveNearbyResultsState } from "../utils/nearbyResultsState";
import { getOpeningStatus } from "@/core/business/utils/openingHoursHelpers";
import { matchesNearbySearch } from "../utils/nearbySearch";
import { resolveNearbyAddressFeedback, resolveNearbyTruncationNotice } from "../utils/nearbyAddressFeedback";
import { compareNearbyRating } from "../utils/nearbyRating";
import { useNearbyBusinesses } from "../hooks/useNearbyBusinesses";
import type { NearbyBusiness } from "../domain/types";
import type { NearbyProviderId } from "../providers/registry";
import {
  NEARBY_DEFAULT_RADIUS_KM,
  NEARBY_MIN_ADDRESS_QUERY_LENGTH,
  NEARBY_QUERY_LIMIT,
  NEARBY_RADIUS_OPTIONS_KM,
  NEARBY_REFERENCE_STORAGE_KEY,
  NEARBY_VISIBLE_RESULTS_LIMIT,
} from "../config/nearbyConfig";
import {
  createNearbyReference,
  formatNearbyReferenceAge,
  isNearbyReferenceExpired,
  parseNearbyReference,
  type NearbyReference,
} from "../utils/nearbyReference";
import "@/core/community-feed/styles/communityIdentity.css";
import "./NearbyPage.css";

interface NearbyPageProps { providerIds: readonly NearbyProviderId[]; }

function clearNearbyReference(): void {
  if (typeof window === "undefined") return;
  try { window.sessionStorage.removeItem(NEARBY_REFERENCE_STORAGE_KEY); } catch { /* armazenamento pode estar bloqueado */ }
}

function readNearbyReference(): NearbyReference | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.sessionStorage.getItem(NEARBY_REFERENCE_STORAGE_KEY);
    const reference = parseNearbyReference(stored, Date.now());
    // Expirada/inválida/legada: descarta em vez de reutilizar como atual.
    if (stored && !reference) clearNearbyReference();
    return reference;
  } catch { return null; }
}

function persistNearbyReference(reference: NearbyReference): void {
  if (typeof window === "undefined") return;
  try { window.sessionStorage.setItem(NEARBY_REFERENCE_STORAGE_KEY, JSON.stringify(reference)); } catch { /* armazenamento pode estar bloqueado */ }
}
type SortMode = "distance" | "name" | "rating";
type NearbyCategoryFilter = "all" | BusinessCategory;

const SORT_OPTIONS: readonly { value: SortMode; label: string }[] = [
  { value: "distance", label: "Mais próximos" },
  { value: "rating", label: "Melhor avaliados" },
  { value: "name", label: "Ordem alfabética" },
];

function NearbyBusinessRow({ business }: { business: NearbyBusiness }) {
  const navigate = useNavigate();
  const openingStatus = getOpeningStatus(business.openingHours);
  const showOpeningStatus = openingStatus.isOpen !== null;
  return (
    <li>
      <button className="nb-row" type="button" onClick={() => navigate(business.canonicalUrl)}>
        <BusinessTile category={business.category} logoUrl={business.logo} />
        <span className="nb-row-copy">
          <strong>{business.name}</strong>
          <span>
            {business.category ? getBusinessCategoryLabel(business.category) : "Empresa local"}
            {business.rating > 0 ? (
              <b><Star aria-hidden="true" /> {business.rating.toFixed(1).replace(".", ",")}</b>
            ) : null}
            {showOpeningStatus ? <span>{openingStatus.message}</span> : null}
          </span>
        </span>
        <span className="nb-row-distance">{formatNearbyDistance(business.distanceMeters)}</span>
      </button>
    </li>
  );
}

export default function NearbyPage({ providerIds }: NearbyPageProps) {
  const navigate = useNavigate();
  const territorialContext = useTerritorialContextOptional();
  const { activeLocation, activeTerritory } = useLocationContext();
  const [radiusKm, setRadiusKm] = useState(NEARBY_DEFAULT_RADIUS_KM);
  const [query, setQuery] = useState("");
  const [addressInput, setAddressInput] = useState("");
  const hasValidAddressInput = addressInput.trim().length >= NEARBY_MIN_ADDRESS_QUERY_LENGTH;
  const [addressRequest, setAddressRequest] = useState("");
  const [savedReference, setSavedReference] = useState<NearbyReference | null>(readNearbyReference);
  const [referenceNow, setReferenceNow] = useState(() => Date.now());
  const [locationEditorOpen, setLocationEditorOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<NearbyCategoryFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("distance");
  const [referenceError, setReferenceError] = useState<string | null>(null);
  const resolved = useMemo<ResolvedTerritory | null>(
    () =>
      territorialContext?.resolved ??
      (activeTerritory?.location
        ? { kind: "location", location: activeTerritory.location }
        : null),
    [activeTerritory?.location, territorialContext?.resolved],
  );
  const routeFallbackLocation = territorialContext ? resolved?.kind === "location" ? resolved.location : null : undefined;
  const businessUrl = territorialContext ? buildModuleTerritoryUrl(MODULE_SLUGS.business, territorialContext.baseUrl) : activeLocation ? buildLocationModuleUrl(activeLocation, MODULE_SLUGS.business) : buildAppModulePath(APP_MODULE_SLUGS.business);
  const mapUrl = territorialContext ? buildModuleTerritoryUrl(MODULE_SLUGS.map, territorialContext.baseUrl) : activeLocation ? buildLocationModuleUrl(activeLocation, MODULE_SLUGS.map) : buildAppModulePath(APP_MODULE_SLUGS.map);
  const territoryLabels = useTerritoryLabels(resolved);
  const { location: resolvedUserLocation, coords: userLocation, status: locationStatus, isGoodForProximity: hasGpsLocation, resolve: resolveLocation, isLoading: gpsLoading } = useResolvedUserLocation({ autoResolve: false, tryGps: true, territoryLocation: routeFallbackLocation });
  const { data: geocodedAddress, isFetching: addressLoading, isError: addressError, isSuccess: addressSuccess } = useGeocoding({ address: addressRequest, enabled: Boolean(addressRequest) });
  const userLatitude = userLocation?.latitude;
  const userLongitude = userLocation?.longitude;
  useEffect(() => {
    if (!geocodedAddress) return;
    const reference = createNearbyReference("address", geocodedAddress.address.formatted || addressInput, geocodedAddress.coordinates.latitude, geocodedAddress.coordinates.longitude);
    if (!reference) { setReferenceError("Endereço sem coordenadas válidas. Revise e tente novamente."); return; }
    setReferenceError(null);
    setSavedReference(reference);
    setReferenceNow(reference.savedAt);
    persistNearbyReference(reference);
    setLocationEditorOpen(false);
  }, [addressInput, geocodedAddress]);
  useEffect(() => {
    if (!hasGpsLocation || userLatitude == null || userLongitude == null) return;
    const reference = createNearbyReference("gps", resolvedUserLocation?.locationName || "Sua localização atual", userLatitude, userLongitude);
    if (!reference) { setReferenceError("GPS sem coordenadas válidas. Digite um endereço para continuar."); return; }
    setReferenceError(null);
    setSavedReference(reference);
    setReferenceNow(reference.savedAt);
    persistNearbyReference(reference);
    setLocationEditorOpen(false);
  }, [hasGpsLocation, resolvedUserLocation?.locationName, userLatitude, userLongitude]);
  // TTL também com a página aberta: relógio de 1 min atualiza o rótulo de
  // idade e descarta a referência vencida em vez de seguir buscando dela.
  useEffect(() => {
    if (!savedReference) return;
    const timer = window.setInterval(() => setReferenceNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [savedReference]);
  const activeReference = savedReference && !isNearbyReferenceExpired(savedReference, referenceNow) ? savedReference : null;
  useEffect(() => {
    if (savedReference && !activeReference) {
      clearNearbyReference();
      setSavedReference(null);
    }
  }, [activeReference, savedReference]);
  // Distância só a partir da referência do usuário: sem média de
  // centros do território nem fallback presumido como origem (278).
  const spatialCenter = activeReference ? { latitude: activeReference.latitude, longitude: activeReference.longitude } : null;
  const isGoodForProximity = spatialCenter !== null;
  const gpsUnavailable = !hasGpsLocation && (locationStatus === "territory" || locationStatus === "fallback" || locationStatus === "error");
  const spatialLocationId = territorialContext ? resolved?.kind === "location" ? routeFallbackLocation?.id : undefined : activeLocation?.id;
  const spatialLocationIds = territorialContext && resolved?.kind === "group" ? territorialContext.activeMemberIds : undefined;
  const { businesses, isLoading: businessesLoading, isError, refetch } = useNearbyBusinesses({ enabled: providerIds.includes("business") && isGoodForProximity, radiusKm, center: spatialCenter, locationId: spatialLocationId, locationIds: spatialLocationIds, limit: NEARBY_QUERY_LIMIT });
  const filteredBusinesses = useMemo(() => {
    const matches = businesses.filter((business) => (activeCategory === "all" || business.category === activeCategory) && matchesNearbySearch(`${business.name} ${business.category} ${business.neighborhood || ""}`, query));
    return [...matches].sort((left, right) => {
      if (sortMode === "name") return left.name.localeCompare(right.name, "pt-BR");
      if (sortMode === "rating") return compareNearbyRating(left.rating, right.rating);
      return compareNearbyDistance(left.distanceMeters, right.distanceMeters);
    });
  }, [activeCategory, businesses, query, sortMode]);
  const visibleBusinesses = filteredBusinesses.slice(0, NEARBY_VISIBLE_RESULTS_LIMIT);
  // Erro de geocoding ≠ endereço não encontrado ≠ silêncio (onda 282).
  const addressFeedback = resolveNearbyAddressFeedback({ hasRequest: Boolean(addressRequest), inputMatchesRequest: addressRequest.startsWith(addressInput.trim()), isFetching: addressLoading, isError: addressError, isSuccess: addressSuccess, hasResult: Boolean(geocodedAddress) });
  const truncationNotice = resolveNearbyTruncationNotice({ visibleCount: visibleBusinesses.length, filteredCount: filteredBusinesses.length, queriedCount: businesses.length, queryLimit: NEARBY_QUERY_LIMIT });
  const locationName = territoryLabels.name || resolvedUserLocation?.locationName || "território selecionado";
  const proximityLocationName = activeReference?.label || "";
  const proximityReferenceAge = activeReference ? formatNearbyReferenceAge(activeReference, referenceNow) : "";
  const isLoading = gpsLoading || addressLoading || businessesLoading;
  const handleRadiusChange = useCallback((value: number) => setRadiusKm(value), []);
  const resultsState = resolveNearbyResultsState({ hasReference: isGoodForProximity, isLoading: businessesLoading, isError, visibleCount: visibleBusinesses.length });
  const isAwaitingLocation = resultsState === "awaiting-location";
  const isResultsLoading = resultsState === "loading";
  const isResultsError = resultsState === "error";
  const hasResults = resultsState === "results";

  const searchAddress = (event: FormEvent) => {
    event.preventDefault();
    if (hasValidAddressInput) setAddressRequest(`${addressInput.trim()}, ${locationName}`);
  };
  const searchByGps = () => {
    setAddressInput("");
    setAddressRequest("");
    void resolveLocation();
  };
  const hasFilters = activeCategory !== "all" || query.trim() !== "";

  if (providerIds.length === 0) {
    return (
      <div className="nb-page community-scope">
        <section className="nb-no-results">
          <strong>Perto de mim indisponível agora</strong>
          <p>Continue explorando as empresas deste território.</p>
          <button className="nb-primary" type="button" onClick={() => navigate(businessUrl)}>Ver empresas</button>
        </section>
      </div>
    );
  }

  const showLocationForm = !isGoodForProximity || locationEditorOpen;

  return (
    <div className="nb-page community-scope">
      {showLocationForm ? (
        <section className="nb-locate" aria-labelledby="nb-locate-title">
          <header>
            <h2 id="nb-locate-title">Onde você quer buscar?</h2>
            {isGoodForProximity ? (
              <button type="button" aria-label="Fechar" onClick={() => setLocationEditorOpen(false)}><X aria-hidden="true" /></button>
            ) : null}
          </header>
          <p>Informe um endereço ou ative o GPS para calcular distâncias reais.</p>
          <button className="nb-primary" type="button" disabled={gpsLoading} onClick={searchByGps}>
            <LocateFixed aria-hidden="true" /> {gpsLoading ? "Procurando você…" : "Usar minha localização"}
          </button>
          <form className="nb-address" onSubmit={searchAddress}>
            <label htmlFor="nb-address">
              <MapPin aria-hidden="true" />
              <input
                id="nb-address"
                value={addressInput}
                onChange={(event) => setAddressInput(event.target.value)}
                placeholder="Ou digite rua ou CEP"
                aria-label="Seu endereço ou CEP"
                autoComplete="street-address"
              />
            </label>
            <button type="submit" disabled={!hasValidAddressInput || addressLoading}>
              {addressLoading ? "Buscando…" : "Buscar"}
            </button>
          </form>
          {referenceError || addressFeedback || gpsUnavailable ? (
            <p className="nb-location-error" role="alert">
              {referenceError ?? (addressFeedback ? addressFeedback.message : "GPS indisponível. Digite um endereço para continuar.")}
            </p>
          ) : null}
        </section>
      ) : (
        <button className="nb-place" type="button" onClick={() => { setAddressInput(""); setAddressRequest(""); setLocationEditorOpen(true); }}>
          <span aria-hidden="true">{savedReference?.type === "gps" ? <Navigation /> : <MapPin />}</span>
          <span><small>Buscando perto de</small><strong>{proximityLocationName}</strong></span>
          <b>Mudar</b>
        </button>
      )}

      {isGoodForProximity ? (
        <>
          <label className="nb-search">
            <Search aria-hidden="true" />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por perto" aria-label="Buscar por perto" />
          </label>
          <div className="nb-chips" role="group" aria-label="Categorias">
            {BUSINESS_CATEGORY_OPTIONS.map(({ value, label }) => (
              <button
                className="community-type"
                data-subject={getBusinessCategorySubject(value)}
                type="button"
                key={value}
                aria-pressed={activeCategory === value}
                onClick={() => setActiveCategory(activeCategory === value ? "all" : value)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="nb-layout">
            <section className="nb-results" aria-labelledby="nb-results-title">
              <header className="nb-heading">
                <h2 id="nb-results-title" aria-live="polite">
                  {isLoading ? "Procurando…" : `${filteredBusinesses.length} ${filteredBusinesses.length === 1 ? "lugar" : "lugares"}`}
                </h2>
                <label className="nb-select">
                  <span className="sr-only">Raio de busca</span>
                  <select value={radiusKm} onChange={(event) => handleRadiusChange(Number(event.target.value))}>
                    {NEARBY_RADIUS_OPTIONS_KM.map((radius) => (
                      <option key={radius} value={radius}>até {formatNearbyDistance(radius * 1000)}</option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden="true" />
                </label>
                <label className="nb-select">
                  <span className="sr-only">Ordenar por</span>
                  <select value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)}>
                    {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                  <ChevronDown aria-hidden="true" />
                </label>
              </header>
              {isResultsError ? (
                <div className="nb-no-results" role="alert">
                  <strong>Não foi possível carregar os resultados.</strong>
                  <p>Isso não quer dizer que não há empresas por perto.</p>
                  <button type="button" onClick={() => void refetch()}>Tentar novamente</button>
                  <button type="button" onClick={() => navigate(businessUrl)}>Ver empresas</button>
                </div>
              ) : isResultsLoading ? (
                <div className="nb-no-results" role="status"><p>Procurando o que está perto de você…</p></div>
              ) : hasResults ? (
                <ul className="nb-list">
                  {visibleBusinesses.map((business) => <NearbyBusinessRow key={business.id} business={business} />)}
                </ul>
              ) : (
                <div className="nb-no-results">
                  <strong>Nenhum resultado neste recorte</strong>
                  <p>Amplie o raio ou remova os filtros para ver mais opções.</p>
                  {hasFilters ? <button type="button" onClick={() => { setActiveCategory("all"); setQuery(""); }}>Remover filtros</button> : null}
                </div>
              )}
              {hasResults && truncationNotice ? <p className="nb-truncation-notice" role="note">{truncationNotice}</p> : null}
            </section>
            <aside className="nb-map" aria-label="Mapa da região">
              <NearbyMiniMap userLocation={spatialCenter} businesses={visibleBusinesses} radiusKm={radiusKm} showProximity />
              <button type="button" aria-label="Abrir mapa completo" title="Abrir mapa completo" onClick={() => navigate(mapUrl)}>
                Abrir mapa <ArrowRight aria-hidden="true" />
              </button>
            </aside>
          </div>
          <NearbyBusinessCta businessUrl={businessUrl} />
        </>
      ) : null}
    </div>
  );
}
