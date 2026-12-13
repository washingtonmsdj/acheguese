/**
 * Registro de territórios — fonte única da hierarquia do portal.
 *
 * Expansão prevista, nesta ordem:  Complexo (4 bairros) → outros bairros → Salvador → Bahia → Brasil.
 * Hoje só o Complexo e seus bairros estão `ativo`; os níveis acima existem como `planejado`,
 * para que nada no portal assuma que "o território" é sempre o Complexo.
 *
 * Regras:
 *  - Código de interface pergunta por `ACTIVE_TERRITORY`, nunca por nomes ou ids literais.
 *  - Conteúdo (empresas, lugares, ônibus) vem de `territoryContent.ts`, por território.
 *  - URLs saem de `territoryPath` / `areaPath`; ver README.md desta pasta.
 *
 * Sem importar nada de `territoryMeta`/`territoryContent`, para não criar ciclo.
 */
import { TERRITORY_CONFIG } from "@/core/routing/config/territory";
import {
  LAUNCH_COMMUNITY_NAME,
  LAUNCH_COMMUNITY_SLUG,
} from "@/core/routing/utils/publicTerritoryFallbacks";
import { HOOD_LABELS, type HoodSlug } from "./territoryData";

export type TerritoryKind = "pais" | "estado" | "cidade" | "territorio" | "bairro";
export type TerritoryStatus = "ativo" | "planejado";

export interface TerritoryNode {
  /** Estável; nunca muda depois de publicado (chave de conteúdo e favoritos). */
  id: string;
  kind: TerritoryKind;
  /** Segmento de URL. */
  slug: string;
  name: string;
  shortName: string;
  parentId: string | null;
  status: TerritoryStatus;
}

const STATE_NAMES: Record<string, string> = { ba: "Bahia" };

const state = TERRITORY_CONFIG.launch.state.toLowerCase();
const city = TERRITORY_CONFIG.launch.city;
const country = TERRITORY_CONFIG.defaultCountry;

export const COUNTRY_ID = country;
export const STATE_ID = state;
export const CITY_ID = city;
export const COMMUNITY_ID = LAUNCH_COMMUNITY_SLUG;

const HOODS = (Object.keys(HOOD_LABELS) as HoodSlug[]).filter((h) => h !== "complexo");

export const TERRITORIES: readonly TerritoryNode[] = [
  { id: COUNTRY_ID, kind: "pais", slug: COUNTRY_ID, name: "Brasil", shortName: "Brasil", parentId: null, status: "planejado" },
  { id: STATE_ID, kind: "estado", slug: STATE_ID, name: STATE_NAMES[state] ?? state.toUpperCase(), shortName: state.toUpperCase(), parentId: COUNTRY_ID, status: "planejado" },
  { id: CITY_ID, kind: "cidade", slug: CITY_ID, name: TERRITORY_CONFIG.launch.name, shortName: TERRITORY_CONFIG.launch.name, parentId: STATE_ID, status: "planejado" },
  {
    id: COMMUNITY_ID,
    kind: "territorio",
    slug: COMMUNITY_ID,
    name: LAUNCH_COMMUNITY_NAME,
    shortName: LAUNCH_COMMUNITY_NAME.replace(/^Complexo do /, ""),
    parentId: CITY_ID,
    status: "ativo",
  },
  ...HOODS.map<TerritoryNode>((h) => ({
    id: h,
    kind: "bairro",
    slug: h,
    name: HOOD_LABELS[h],
    shortName: HOOD_LABELS[h],
    parentId: COMMUNITY_ID,
    status: "ativo",
  })),
];

/** Território que o portal serve hoje. Trocar aqui (ou por env) muda o portal inteiro. */
export const ACTIVE_TERRITORY_ID = COMMUNITY_ID;

const BY_ID = new Map(TERRITORIES.map((t) => [t.id, t]));

export function getTerritory(id: string): TerritoryNode | null {
  return BY_ID.get(id) ?? null;
}

export const ACTIVE_TERRITORY: TerritoryNode = BY_ID.get(ACTIVE_TERRITORY_ID) as TerritoryNode;

export function childrenOf(id: string): TerritoryNode[] {
  return TERRITORIES.filter((t) => t.parentId === id);
}

/** Do pai direto até a raiz (país). */
export function ancestorsOf(id: string): TerritoryNode[] {
  const out: TerritoryNode[] = [];
  let cur = getTerritory(id)?.parentId ?? null;
  while (cur) {
    const node = getTerritory(cur);
    if (!node) break;
    out.push(node);
    cur = node.parentId;
  }
  return out;
}

/**
 * URL canônica do território, no padrão do roteamento público:
 *   país /br · estado /ba · cidade /ba/salvador · território e bairro /ba/salvador/<slug>
 */
export function territoryPath(id: string): string {
  const node = getTerritory(id);
  if (!node) return "/";
  switch (node.kind) {
    case "pais": return `/${node.slug}`;
    case "estado": return `/${node.slug}`;
    case "cidade": return `/${STATE_ID}/${node.slug}`;
    default: return `/${STATE_ID}/${CITY_ID}/${node.slug}`;
  }
}
