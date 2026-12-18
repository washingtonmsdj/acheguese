import type { CityMetadata } from "@/core/city/services/CityService";

/**
 * SSOT da leitura do formulario de indicadores da cidade.
 * Contagem limpa/invalida nunca vira 0 inventado: ou o admin digita
 * um inteiro >= 0 explicito (zero medido continua zero), ou o
 * salvamento e recusado com motivo. Ano/area sao opcionais: vazio
 * limpa (null), preenchido precisa ser possivel.
 */
export interface CityMetadataFormValues {
  population: number;
  districts_count: number;
  active_businesses: number;
  schools_count: number;
  professionals_count: number;
  bus_lines_count: number;
  description: string;
  founded_year: number | null;
  area_km2: number | null;
}

// Campos opcionais nos dois ramos: com `strict: false` o TS nao estreita
// a union pelo discriminante (mesmo padrao de TerritorialGroupFormParse).
export type CityMetadataFormResult =
  | {
      ok: true;
      values: CityMetadataFormValues & Partial<CityMetadata>;
      error?: undefined;
    }
  | { ok: false; error: string; values?: undefined };

const COUNT_FIELDS = [
  ["population", "Populacao"],
  ["districts_count", "Numero de bairros"],
  ["active_businesses", "Empresas ativas"],
  ["schools_count", "Escolas"],
  ["professionals_count", "Profissionais"],
  ["bus_lines_count", "Linhas de onibus"],
] as const;

function parseCount(raw: string | null | undefined, label: string): number | string {
  const text = (raw ?? "").trim();
  if (!text) return `${label}: informe um valor (campo vazio nao grava zero).`;
  const value = Number(text);
  if (!Number.isInteger(value) || value < 0) {
    return `${label}: use um numero inteiro maior ou igual a zero.`;
  }
  return value;
}

export function parseCityMetadataForm(
  fields: Record<string, string | null | undefined>,
  currentYear: number = new Date().getFullYear(),
): CityMetadataFormResult {
  const values = {} as Record<string, number>;
  for (const [key, label] of COUNT_FIELDS) {
    const parsed = parseCount(fields[key], label);
    if (typeof parsed === "string") return { ok: false, error: parsed };
    values[key] = parsed;
  }

  const foundedText = (fields.founded_year ?? "").trim();
  let foundedYear: number | null = null;
  if (foundedText) {
    const year = Number(foundedText);
    if (!Number.isInteger(year) || year <= 0 || year > currentYear) {
      return { ok: false, error: "Ano de fundacao: use um ano valido, nao futuro." };
    }
    foundedYear = year;
  }

  const areaText = (fields.area_km2 ?? "").trim();
  let areaKm2: number | null = null;
  if (areaText) {
    const area = Number(areaText);
    if (!Number.isFinite(area) || area <= 0) {
      return { ok: false, error: "Area (km2): use um numero maior que zero ou deixe vazio." };
    }
    areaKm2 = area;
  }

  return {
    ok: true,
    values: {
      population: values.population,
      districts_count: values.districts_count,
      active_businesses: values.active_businesses,
      schools_count: values.schools_count,
      professionals_count: values.professionals_count,
      bus_lines_count: values.bus_lines_count,
      description: fields.description ?? "",
      founded_year: foundedYear,
      area_km2: areaKm2,
    },
  };
}
