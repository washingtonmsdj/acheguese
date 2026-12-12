import { LAUNCH_COMMUNITY_MEMBER_LABELS } from "@/core/routing/utils/publicTerritoryFallbacks";
import { normalizeText } from "./directoryUtils";
import { HOOD_LABELS, type HoodSlug } from "./territoryContent";
import { ACTIVE_TERRITORY, CITY_ID, STATE_ID, getTerritory } from "./territoryRegistry";

/**
 * Nomes do território ativo, usados pela home, pelas páginas e pelo esqueleto.
 * Vêm do registro (`territoryRegistry.ts`); não escreva nomes de território nos componentes.
 */
export const COMMUNITY_NAME = ACTIVE_TERRITORY.name;
export const COMMUNITY_SHORT = ACTIVE_TERRITORY.shortName;
export const STATE = STATE_ID.toUpperCase();
export const CITY = getTerritory(CITY_ID)?.name ?? CITY_ID;

const HOOD_SLUGS = Object.keys(HOOD_LABELS).filter((k) => k !== "complexo") as HoodSlug[];

function hoodSlugFor(name: string): HoodSlug | null {
  const n = normalizeText(name);
  return HOOD_SLUGS.find((slug) => normalizeText(HOOD_LABELS[slug]).startsWith(n)) ?? null;
}

function neighborhoodDescription(name: string): string {
  if (name === "Nordeste de Amaralina") return "O coração do Complexo, berço da cultura e do movimento local.";
  if (name === "Santa Cruz") return "Comunidade histórica com forte identidade de bairro.";
  if (name === "Vale das Pedrinhas") return "Território de moradia, comércio de rua e vizinhança ativa.";
  if (name === "Chapada") return "Chapada do Rio Vermelho, onde a comunidade se expande no alto.";
  return "Parte do Complexo do Nordeste de Amaralina.";
}

export const NEIGHBORHOODS = LAUNCH_COMMUNITY_MEMBER_LABELS.map((name, i) => ({
  id: i,
  name,
  slug: hoodSlugFor(name),
  description: neighborhoodDescription(name),
}));
export const NEIGHBORHOOD_COUNT = NEIGHBORHOODS.length;

const NUMBER_WORDS = ["Zero", "Um", "Dois", "Três", "Quatro", "Cinco", "Seis", "Sete", "Oito", "Nove", "Dez"];
export const NEIGHBORHOOD_COUNT_WORD = NUMBER_WORDS[NEIGHBORHOOD_COUNT] ?? String(NEIGHBORHOOD_COUNT);
export const NEIGHBORHOOD_NAMES_LABEL = new Intl.ListFormat("pt-BR", {
  style: "long",
  type: "conjunction",
}).format(NEIGHBORHOODS.map((hood) => hood.name));
