import React from "react";
import {
  Building2,
  Check,
  ChevronDown,
  Home,
  MapPin,
  Repeat,
} from "lucide-react";
import { Link } from "react-router-dom";

import { COMMUNITY_LOCATION_SCOPE_COPY } from "@/core/community-feed/utils/communityCopy";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

type LocationScopeId = "city" | "neighborhood" | "street";

interface LocationScopeCardsProps {
  city?: string | null;
  neighborhood?: string | null;
  isTerritorialGroup?: boolean;
  street?: string | null;
  streetAvailable?: boolean;
  currentScope: string;
  onScopeChange: (scope: LocationScopeId) => void;
}

/** O nome do lugar é o próprio botão: abre a escolha entre bairro, cidade e rua. */
export function LocationScopeCards({
  city,
  neighborhood,
  isTerritorialGroup = false,
  street,
  streetAvailable = false,
  currentScope,
  onScopeChange,
}: LocationScopeCardsProps) {
  const copy = COMMUNITY_LOCATION_SCOPE_COPY;
  const options: ReadonlyArray<{
    id: LocationScopeId;
    icon: React.ElementType;
    label: string;
    value: string;
    available: boolean;
  }> = [
    {
      id: "neighborhood",
      icon: MapPin,
      label: isTerritorialGroup
        ? copy.neighborhoodGroupLabel
        : copy.neighborhoodLabel,
      value:
        neighborhood ||
        (isTerritorialGroup
          ? copy.neighborhoodGroupFallbackValue
          : copy.neighborhoodFallbackValue),
      available: true,
    },
    {
      id: "city",
      icon: Building2,
      label: copy.cityLabel,
      value: city || copy.cityFallbackValue,
      available: true,
    },
    {
      id: "street",
      icon: Home,
      label: copy.streetLabel,
      // Sem rua cadastrada o toque continua valendo: a página explica como cadastrar.
      value: streetAvailable
        ? street || copy.streetFallbackValue
        : copy.streetMissingValue,
      available: streetAvailable,
    },
  ];

  const current =
    options.find(({ id, available }) => available && id === currentScope) ??
    options[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${current.value}. Trocar de onde vêm as publicações`}
          className="-ml-1 inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-lg px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="truncate">{current.value}</span>
          <ChevronDown
            className="h-5 w-5 shrink-0 text-primary"
            aria-hidden="true"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="community-scope w-72 max-w-[calc(100vw-2rem)] rounded-2xl border-border bg-card p-1.5 text-card-foreground"
      >
        {options.map(({ id, icon: Icon, label, value, available }) => (
          <DropdownMenuItem
            key={id}
            onSelect={() => onScopeChange(id)}
            aria-label={`Filtrar por ${label}: ${value}`}
            className="min-h-14 cursor-pointer gap-3 rounded-xl px-3"
          >
            <Icon
              className="h-5 w-5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-medium">
                {value}
              </span>
              <span className="block text-sm text-muted-foreground">
                {label}
              </span>
            </span>
            {available && id === current.id ? (
              <Check
                className="h-5 w-5 shrink-0 text-primary"
                aria-hidden="true"
              />
            ) : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem
          asChild
          className="min-h-12 cursor-pointer gap-3 rounded-xl px-3 text-base"
        >
          <Link to="/?trocar=territorio">
            <Repeat
              className="h-5 w-5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            Ir para outro bairro
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
