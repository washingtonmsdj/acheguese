/**
 * Conteúdo por território — a única porta de entrada para dados do portal.
 *
 * Páginas e utilitários importam daqui, nunca de `territoryData` (arquivo GERADO do
 * território Complexo). Para adicionar um território: gerar o pacote de dados, registrar em
 * CONTENT_PACKS e marcar o território como `ativo` em `territoryRegistry.ts`.
 */
import * as complexo from "./territoryData";
import type {
  BusinessGroup,
  HoodSlug,
  PlaceType,
  TerritoryBusiness,
  TerritoryBusLine,
  TerritoryPlace,
} from "./territoryData";
import { ACTIVE_TERRITORY_ID, COMMUNITY_ID } from "./territoryRegistry";

export type {
  BusinessGroup,
  HoodSlug,
  PlaceType,
  TerritoryBusiness,
  TerritoryBusLine,
  TerritoryPlace,
};

export interface TerritoryContentPack {
  territoryId: string;
  /** Data (AAAA-MM-DD) da exportação que gerou o pacote. */
  exportedAt: string;
  totals: { businessesMapped: number; placesMapped: number };
  hoodLabels: Record<HoodSlug, string>;
  businessGroupLabels: Record<BusinessGroup, string>;
  placeTypeLabels: Record<PlaceType, string>;
  businesses: readonly TerritoryBusiness[];
  places: readonly TerritoryPlace[];
  busLines: readonly TerritoryBusLine[];
}

export const CONTENT_PACKS: Readonly<Record<string, TerritoryContentPack>> = {
  [COMMUNITY_ID]: {
    territoryId: COMMUNITY_ID,
    exportedAt: complexo.TERRITORY_DATA_EXPORTED_AT,
    totals: complexo.TERRITORY_TOTALS,
    hoodLabels: complexo.HOOD_LABELS,
    businessGroupLabels: complexo.BUSINESS_GROUP_LABELS,
    placeTypeLabels: complexo.PLACE_TYPE_LABELS,
    businesses: complexo.BUSINESSES,
    places: complexo.PLACES,
    busLines: complexo.BUS_LINES,
  },
};

/** Pacote de um território; null quando ainda não há dados verificados (ex.: planejado). */
export function getContentPack(territoryId: string): TerritoryContentPack | null {
  return CONTENT_PACKS[territoryId] ?? null;
}

const ACTIVE = getContentPack(ACTIVE_TERRITORY_ID);
if (!ACTIVE) {
  throw new Error(`Território ativo "${ACTIVE_TERRITORY_ID}" não tem pacote de conteúdo.`);
}

export const ACTIVE_CONTENT: TerritoryContentPack = ACTIVE;

/** Atalhos do território ativo (mesmos nomes do pacote gerado). */
export const BUSINESSES = ACTIVE_CONTENT.businesses;
export const PLACES = ACTIVE_CONTENT.places;
export const BUS_LINES = ACTIVE_CONTENT.busLines;
export const HOOD_LABELS = ACTIVE_CONTENT.hoodLabels;
export const BUSINESS_GROUP_LABELS = ACTIVE_CONTENT.businessGroupLabels;
export const PLACE_TYPE_LABELS = ACTIVE_CONTENT.placeTypeLabels;
export const TERRITORY_DATA_EXPORTED_AT = ACTIVE_CONTENT.exportedAt;
export const TERRITORY_TOTALS = ACTIVE_CONTENT.totals;
