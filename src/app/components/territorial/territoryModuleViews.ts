import { Home, Map, Navigation, Search, Store } from "lucide-react";
import type { TerritoryModuleNavItem } from "./TerritoryModuleNav";

export interface TerritoryModuleUrls {
  home: string;
  business: string;
  map: string;
  nearby: string;
  search: string;
}

export type TerritoryModuleView = "map" | "business" | "nearby" | "search";

/** Título e frase de cada módulo: os mesmos com ou sem território na URL. */
export const TERRITORY_MODULE_COPY: Record<
  TerritoryModuleView,
  { title: string; description: string }
> = {
  business: {
    title: "Empresas",
    description: "Comércio e serviços de quem é daqui.",
  },
  nearby: {
    title: "Perto de mim",
    description: "O que tem na sua volta, do mais perto para o mais longe.",
  },
  map: {
    title: "Mapa",
    description: "Cada casinha é um lugar. Toque para conhecer.",
  },
  search: {
    title: "Buscar",
    description: "Empresas, serviços e lugares do território.",
  },
};

export function buildTerritoryModuleNavItems(
  urls: TerritoryModuleUrls,
): readonly TerritoryModuleNavItem[] {
  return [
    { id: "home", label: "Visão geral", href: urls.home, icon: Home },
    { id: "map", label: "Mapa", href: urls.map, icon: Map },
    { id: "business", label: "Empresas", href: urls.business, icon: Store },
    { id: "nearby", label: "Perto de mim", href: urls.nearby, icon: Navigation },
    { id: "search", label: "Buscar", href: urls.search, icon: Search },
  ];
}
