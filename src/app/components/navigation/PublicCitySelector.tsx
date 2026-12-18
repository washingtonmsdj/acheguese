import { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { MapPin, ChevronDown } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { Input } from "@/shared/components/ui/input";
import {
  APP_MODULE_SLUGS,
  getAppModuleSlugFromPath,
} from "@/shared/config/moduleSlugs";
import { buildModuleTerritoryUrl, type ModuleSlug } from "@/core/routing/utils/territoryUrls";
import {
  isPlatformCapabilityEnabled,
  isProductModuleEnabled,
} from "@/shared/config/lifecycleRegistry";
import type { PlatformCapabilityKey } from "@/shared/config/platformCapabilityRegistry";
import type { ProductModuleKey } from "@/shared/config/productModuleRegistry";
import { useLocations } from "@/core/location/hooks/useLocations";
import { usePublicBrowsingCity } from "@/core/location/hooks/usePublicBrowsingCity";
import { useCityMetadataList } from "@/core/city/hooks/useCityMetadataList";
import { resolveFallbackCityStatus, type CityStatus } from "@/core/city/services/CityService";

type PublicCityLifecycleSurface =
  | { kind: "product"; surface: ProductModuleKey }
  | { kind: "capability"; surface: PlatformCapabilityKey };

const PUBLIC_CITY_MODULE_SURFACES = {
  [APP_MODULE_SLUGS.business]: { kind: "product", surface: "business" },
  [APP_MODULE_SLUGS.services]: { kind: "product", surface: "services" },
  [APP_MODULE_SLUGS.gastronomy]: { kind: "product", surface: "gastronomy" },
  // events fora: destino vivo e /agenda (portal), sem rota territorial
  // /eventos para preservar ao trocar de cidade; cai na home da cidade.
  [APP_MODULE_SLUGS.classifieds]: { kind: "product", surface: "classifieds" },
  [APP_MODULE_SLUGS.jobs]: { kind: "product", surface: "jobs" },
  [APP_MODULE_SLUGS.search]: { kind: "capability", surface: "search" },
  buscar: { kind: "capability", surface: "search" },
  [APP_MODULE_SLUGS.map]: { kind: "capability", surface: "map" },
  [APP_MODULE_SLUGS.education]: { kind: "product", surface: "education" },
  [APP_MODULE_SLUGS.touristPoints]: { kind: "product", surface: "touristPoints" },
  [APP_MODULE_SLUGS.community]: { kind: "product", surface: "community" },
} as const satisfies Record<string, PublicCityLifecycleSurface>;

function isPublicCitySurfaceEnabled(
  entry: PublicCityLifecycleSurface,
): boolean {
  return entry.kind === "product"
    ? isProductModuleEnabled(entry.surface)
    : isPlatformCapabilityEnabled(entry.surface);
}

const PUBLIC_CITY_MODULE_SET = new Set<string>(
  Object.entries(PUBLIC_CITY_MODULE_SURFACES)
    .filter(([, entry]) => isPublicCitySurfaceEnabled(entry))
    .map(([module]) => module),
);

type PublicCityModuleSlug = Extract<
  (typeof APP_MODULE_SLUGS)[keyof typeof APP_MODULE_SLUGS],
  ModuleSlug
>;

function isPublicCityModuleSlug(
  value: (typeof APP_MODULE_SLUGS)[keyof typeof APP_MODULE_SLUGS],
): value is PublicCityModuleSlug {
  return PUBLIC_CITY_MODULE_SET.has(value);
}

function buildModulePath(
  module: PublicCityModuleSlug | "buscar",
  state: string,
  city: string,
): string {
  const territoryPath = `/${state}/${city}`;

  if (module === "buscar") {
    return `${territoryPath}/buscar`;
  }

  return buildModuleTerritoryUrl(module, territoryPath);
}

function buildPathForCurrentContext(pathname: string, state: string, city: string): string {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return `/${state}/${city}`;

  const module = getAppModuleSlugFromPath(pathname);
  if (module && isPublicCityModuleSlug(module)) {
    return buildModulePath(module, state, city);
  }

  const searchAliasIndex = parts.findIndex((segment) => segment === "buscar");
  if (
    searchAliasIndex >= 2 &&
    /^[a-z]{2}$/i.test(parts[0] ?? "") &&
    parts[1] &&
    PUBLIC_CITY_MODULE_SET.has("buscar")
  ) {
    return buildModulePath("buscar", state, city);
  }

  return `/${state}/${city}`;
}

function normalizeCitySlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function getCityOperationalLabel(status: CityStatus): "Ativa" | "Em implantação" {
  return status === "active" ? "Ativa" : "Em implantação";
}

interface PublicCitySelectorProps {
  compact?: boolean;
}

export function PublicCitySelector({ compact = false }: PublicCitySelectorProps) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { active, setSelectedCity } = usePublicBrowsingCity();
  const { data: locations = [] } = useLocations();
  const { data: cityMetadata = [] } = useCityMetadataList();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const cityStatusMap = useMemo(() => {
    const map = new Map<string, CityStatus>();
    for (const city of cityMetadata) {
      const state = city.state.toLowerCase();
      const slug = normalizeCitySlug(city.city);
      map.set(`${state}:${slug}`, city.city_status ?? "coming_soon");
    }
    return map;
  }, [cityMetadata]);

  const cities = useMemo(
    () => locations.filter((loc) => loc.type === "city" && loc.status === "active"),
    [locations],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cities;
    return cities.filter((city) => city.name.toLowerCase().includes(q));
  }, [cities, query]);

  const currentLabel = useMemo(() => {
    const current = cities.find((city) => {
      const parts = city.geographic_path.split("/").filter(Boolean);
      return parts[1] === active.state && parts[2] === active.city;
    });
    return current?.name ?? active.city;
  }, [cities, active.city, active.state]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          className={`w-full justify-between text-sm text-territory-ink hover:bg-territory-raised ${compact ? "h-9 px-2" : "h-10 rounded-xl px-3"}`}
        >
          <span className="inline-flex min-w-0 items-center gap-2">
            <MapPin className="h-4 w-4 text-territory-brand" />
            <span className="truncate">
              Cidade: <strong>{currentLabel}</strong>
            </span>
          </span>
          <ChevronDown className="h-4 w-4 text-territory-muted" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[340px] rounded-2xl border-territory-border bg-territory-surface p-3 text-territory-ink shadow-xl"
        align="start"
      >
        <div className="space-y-3">
          <p className="text-xs text-territory-muted">
            Navegação pública por cidade. Não altera endereço residencial ou comunidade.
          </p>
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar cidade..."
            className="border-territory-border bg-territory-surface text-territory-ink placeholder:text-territory-muted"
          />
          <div className="max-h-72 overflow-y-auto rounded-xl border border-territory-border">
            {filtered.map((city) => {
              const parts = city.geographic_path.split("/").filter(Boolean);
              const state = parts[1];
              const citySlug = parts[2];
              const isActive = state === active.state && citySlug === active.city;
              const statusKey = `${state.toLowerCase()}:${citySlug.toLowerCase()}`;
              const cityStatus = getCityOperationalLabel(
                cityStatusMap.get(statusKey) ?? resolveFallbackCityStatus(state, citySlug),
              );

              return (
                <button
                  key={city.id}
                  type="button"
                  className={`flex w-full items-center justify-between px-3 py-2.5 text-left text-sm text-territory-ink hover:bg-territory-raised ${
                    isActive ? "bg-territory-brand/10" : ""
                  }`}
                  onClick={() => {
                    setSelectedCity(state, citySlug);
                    navigate(buildPathForCurrentContext(pathname, state, citySlug));
                    setOpen(false);
                  }}
                >
                  <span className="min-w-0 truncate">{city.name}</span>
                  <span className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        cityStatus === "Ativa"
                          ? "bg-territory-success/12 text-territory-success"
                          : "bg-territory-warning/12 text-territory-warning"
                      }`}
                    >
                      {cityStatus}
                    </span>
                    <span className="text-xs uppercase text-territory-muted">{state}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
