import type { MapEntityType, MapMarker } from "@/core/maps/types/core";
import { MARKER_TYPE_CONFIG } from "@/core/maps/config/markerConfig";
import {
  getBusinessCategoryLabel,
  isBusinessCategory,
  normalizeBusinessCategoryId,
} from "@/shared/taxonomy/businessCategories";

/**
 * Apresentação de marcador fail-closed: tipo/categoria não provados
 * nunca viram outro tipo/categoria nem ecoam slug/sentinela na tela.
 * Tipo provado usa o label do SSOT `markerConfig` (antes o slug em
 * inglês vazava: "Tourist point", "User location"); categoria de
 * empresa só entra se o SSOT de taxonomia a reconhece (antes qualquer
 * string virava faceta/filtro e o label afirmava "Outros").
 */

function cleanCategory(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/\s+/g, " ");
  if (!cleaned) return null;
  const lower = cleaned.toLocaleLowerCase("pt-BR");
  if (lower === "undefined" || lower === "null") return null;
  return cleaned;
}

/** Categoria de empresa provada pelo SSOT, já canônica; senão null. */
function provenBusinessCategory(value: unknown): string | null {
  const cleaned = cleanCategory(value);
  if (!cleaned) return null;
  if (isBusinessCategory(cleaned)) return cleaned;
  // Alias conhecido canoniza para a mesma faceta; desconhecido cai em
  // "outros" no normalize — isso é ausência de prova, não categoria.
  const canonical = normalizeBusinessCategoryId(cleaned);
  return canonical === "outros" ? null : canonical;
}

function provenMarkerType(marker: MapMarker): MapEntityType | null {
  const type: unknown = marker?.type;
  if (typeof type !== "string") return null;
  return Object.prototype.hasOwnProperty.call(MARKER_TYPE_CONFIG, type)
    ? (type as MapEntityType)
    : null;
}

export function isBusinessMarker(marker: MapMarker): boolean {
  return provenMarkerType(marker) === "business";
}

export function getMapMarkerCategory(marker: MapMarker): string | null {
  const type = provenMarkerType(marker);
  if (!type) return null;
  const category = marker.metadata?.category;
  return type === "business"
    ? provenBusinessCategory(category)
    : cleanCategory(category);
}

export function getMapCategoryLabel(category: string): string {
  const cleaned = cleanCategory(category);
  if (!cleaned) return "Categoria desconhecida";
  const business = provenBusinessCategory(cleaned);
  if (business) return getBusinessCategoryLabel(business);
  // Faceta livre de outro tipo (ex.: evento): exibe o dado limpo,
  // nunca o "Outros" da taxonomia de empresas.
  const label = cleaned.replace(/_/g, " ");
  return label.charAt(0).toLocaleUpperCase("pt-BR") + label.slice(1);
}

export function getMapMarkerCategoryLabel(marker: MapMarker): string {
  const type = provenMarkerType(marker);
  if (!type) return "Tipo desconhecido";
  const category = getMapMarkerCategory(marker);
  if (category) return getMapCategoryLabel(category);
  // Ponto vindo da URL (?lat=&lng=): não é categoria, é o lugar que a pessoa abriu.
  if (type === "user_location") return "Lugar marcado";
  return MARKER_TYPE_CONFIG[type].label;
}
