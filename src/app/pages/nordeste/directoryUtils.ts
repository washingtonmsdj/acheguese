import { BUS_LINES, BUSINESSES, HOOD_LABELS, PLACES, type HoodSlug, type PlaceType, type TerritoryBusLine } from "./territoryContent";

/** Utilidades e contagens do diretório (fora do arquivo de componentes, por causa do fast refresh). */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export const SERVICE_PLACES_COUNT = PLACES.length;
export const VERIFIED_BUSINESSES_COUNT = BUSINESSES.length;

const PLACE_TYPES: readonly PlaceType[] = ["saude", "seguranca", "social", "educacao", "transporte", "cultura"];

/** Tipo de serviço vindo da URL (?tipo=transporte); inválido cai em saúde, nunca quebra. */
export function parsePlaceType(value: string | null): PlaceType {
  return PLACE_TYPES.includes(value as PlaceType) ? (value as PlaceType) : "saude";
}

/**
 * Busca de linhas por código, destino ou bairro, sem acento e com vários
 * termos ("lapa nordeste" exige os dois). Só filtra o dado já verificado;
 * não inventa linha, horário nem trajeto.
 */
export function filterBusLines(lines: readonly TerritoryBusLine[], query: string): TerritoryBusLine[] {
  const terms = normalizeText(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...lines];
  return lines.filter((line) => {
    const haystack = normalizeText(`${line.code} ${line.route} ${HOOD_LABELS[line.hood]}`);
    return terms.every((term) => haystack.includes(term));
  });
}

export type BusHoodFilter = HoodSlug | "todos";

/** Bairro das linhas vindo da URL (?bairro=santa-cruz); invalido cai em todos. */
export function parseBusHood(value: string | null): BusHoodFilter {
  return value !== null && BUS_LINES.some((line) => line.hood === value) ? (value as HoodSlug) : "todos";
}

/** Filtra linhas ja buscadas pelo bairro atendido; todos nao filtra. */
export function filterBusLinesByHood(lines: readonly TerritoryBusLine[], hood: BusHoodFilter): TerritoryBusLine[] {
  return hood === "todos" ? [...lines] : lines.filter((line) => line.hood === hood);
}

/** Contagem por bairro dos chips: todo bairro atendido aparece, mesmo com 0 na busca. */
export function countBusLinesByHood(lines: readonly TerritoryBusLine[]): Partial<Record<BusHoodFilter, number>> {
  const counts: Partial<Record<BusHoodFilter, number>> = { todos: lines.length };
  for (const line of BUS_LINES) counts[line.hood] ??= 0;
  for (const line of lines) counts[line.hood] = (counts[line.hood] ?? 0) + 1;
  return counts;
}

export interface BusLineGroup {
  hood: TerritoryBusLine["hood"];
  label: string;
  lines: TerritoryBusLine[];
}

/**
 * Agrupa as linhas (ja filtradas) pelo bairro do Complexo que atendem,
 * na ordem em que o bairro aparece no dado verificado, com as linhas
 * ordenadas pelo codigo em ordem natural (0140 antes de 1002).
 * So organiza; nao inventa linha, final nem trajeto.
 */
export function groupBusLinesByHood(lines: readonly TerritoryBusLine[]): BusLineGroup[] {
  const groups = new Map<TerritoryBusLine["hood"], BusLineGroup>();
  for (const line of lines) {
    let group = groups.get(line.hood);
    if (!group) {
      group = { hood: line.hood, label: HOOD_LABELS[line.hood], lines: [] };
      groups.set(line.hood, group);
    }
    group.lines.push(line);
  }
  for (const group of groups.values()) {
    group.lines.sort((a, b) => a.code.localeCompare(b.code, "pt-BR", { numeric: true }));
  }
  return [...groups.values()];
}
