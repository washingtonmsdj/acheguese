import type { LucideIcon } from "lucide-react";
import type { TerritoryPolygon as MapTerritoryPolygon } from "@/core/maps/hooks/useTerritoryPolygon";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import type { ProvenanceVerdict } from "@/core/business/dataProvenance";

export interface Business {
  readonly id: string;
  readonly business_data_id?: string;
  readonly name: string;
  readonly slug?: string;
  readonly category: string;
  readonly subcategoria?: string;
  readonly rating: number;
  readonly reviews: number;
  readonly distance: string;
  readonly walkTime: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly premium: boolean;
  /** Tri-estado SSOT (onda 21): null = horario nao informado, nunca "Fechado". */
  readonly isOpen: boolean | null;
  readonly statusText?: string;
  readonly neighborRecs: number;
  readonly favoritesCount: number;
  readonly lastVisit: string;
  readonly coords: {
    readonly lat: number;
    readonly lng: number;
  };
  readonly phone?: string;
  readonly whatsapp?: string;
  readonly email?: string;
  readonly website?: string;
  readonly logoUrl?: string | null;
  readonly is_premium?: boolean;
  readonly is_verified?: boolean;
  /** Veredito da proveniência que sustenta (ou derruba) o selo. */
  readonly provenance_verdict?: ProvenanceVerdict;
  readonly isFeatured?: boolean;
  readonly geographic_path?: string | null;
  readonly horario_funcionamento?: Record<
    string,
    { open: string; close: string; closed?: boolean } | { closed: true; open?: string; close?: string }
  >;
  /** Flags canônicas do modelo (`tem_delivery`/`aceita_pix`), p/ filtro/tag. */
  readonly hasDelivery?: boolean;
  readonly acceptsPix?: boolean;
  readonly formas_pagamento?: readonly string[];
  readonly especialidades?: readonly string[];
  readonly facilidades?: readonly string[];
  readonly modos_atendimento?: readonly string[];
  readonly distanceMeters?: number;
  readonly createdAt?: string;
}

export interface Category {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly count?: string;
  readonly iconColor: string;
  readonly bg: string;
  readonly slug: string;
}

export interface HeroStat {
  readonly label: string;
  readonly value: string;
}

export interface QuickFilter {
  readonly id: string;
  readonly label: string;
  readonly icon: LucideIcon;
}

// Sem "distance": a landing não tem distância provada por empresa
// (ver businessSortOptions.ts); oferecer "Mais próximas" seria falso.
export type BusinessSortOption =
  | "relevance"
  | "recommendations"
  | "rating"
  | "recent";

export interface BusinessHighlight {
  readonly business: Business;
  readonly label: string;
  readonly description: string;
  readonly tone: "teal" | "cyan" | "emerald";
}

export type TerritoryPolygon = MapTerritoryPolygon;

export interface EmpresasCategoriasSectionProps {
  readonly categories: readonly Category[];
  readonly activeCategory: string;
  readonly onSelectCategory: (slug: string) => void;
}

export interface EmpresasHeroSectionProps {
  readonly territoryName: string;
  readonly businesses: readonly Business[];
  readonly territoryPolygons: readonly TerritoryPolygon[];
  readonly resolved: ResolvedTerritory | null | undefined;
  readonly isLoadingBounds: boolean;
  readonly stats: readonly HeroStat[];
  readonly primaryHref: string;
  readonly primaryLabel: string;
  readonly secondaryHref: string;
  readonly secondaryLabel: string;
  readonly mapHref: string;
  readonly onOpenLocationDialog: () => void;
  readonly onOpenBusiness: (business: Business) => void;
}

export interface EmpresasFiltrosSectionProps {
  readonly filters: readonly QuickFilter[];
  readonly activeFilters: readonly string[];
  readonly onToggleFilter: (id: string) => void;
  readonly resultCount: number;
  readonly isLoading?: boolean;
  readonly isError?: boolean;
  readonly hasNextPage?: boolean;
  readonly sortBy: BusinessSortOption;
  readonly onSortChange: (value: BusinessSortOption) => void;
}

export interface EmpresasRecomendacoesSectionProps {
  readonly highlights: readonly BusinessHighlight[];
  /** Estado de favorito provado por empresa; `null` = leitura desconhecida. */
  readonly savedStateFor: (businessDataId: string | undefined) => boolean | null;
  readonly onToggleSave: (id: string, event: React.MouseEvent) => void;
  readonly onOpenBusiness: (business: Business) => void;
}

export interface EmpresasListaSectionProps {
  readonly businesses: readonly Business[];
  readonly isLoading?: boolean;
  readonly isError?: boolean;
  readonly hasNextPage?: boolean;
  readonly mapHref: string;
  /** Estado de favorito provado por empresa; `null` = leitura desconhecida. */
  readonly savedStateFor: (businessDataId: string | undefined) => boolean | null;
  readonly onToggleSave: (id: string, event: React.MouseEvent) => void;
  readonly onOpenBusiness: (business: Business) => void;
}

export interface CategoryCardProps {
  readonly category: Category;
  readonly isActive: boolean;
  readonly onClick: () => void;
}

export interface BusinessCardProps {
  readonly business: Business;
  readonly onClick: () => void;
  readonly onToggleSave: (id: string, event: React.MouseEvent) => void;
  /** `null` = favorito desconhecido (loading/erro): nunca afirmar não salvo. */
  readonly isSaved: boolean | null;
}

export interface TopBusinessCardProps {
  readonly highlight: BusinessHighlight;
  readonly onClick: () => void;
  readonly onToggleSave: (id: string, event: React.MouseEvent) => void;
  /** `null` = favorito desconhecido (loading/erro): nunca afirmar não salvo. */
  readonly isSaved: boolean | null;
}

export interface QuickFilterChipProps {
  readonly filter: QuickFilter;
  readonly isActive: boolean;
  readonly onClick: () => void;
}
