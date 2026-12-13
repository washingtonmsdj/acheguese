import { resolveMediaAssetSource } from "@/core/media/references/mediaAssetReference";
import type { Database } from "@/integrations/supabase";
import {
  CLASSIFIED_STATUS,
  CLASSIFIED_STATUS_VALUES,
  type ClassifiedStatusValue,
} from "../constants/statuses";
import type { ClassifiedData, ClassifiedTerritory } from "./types";
import { CLASSIFIED_PHOTOS_MAX_COUNT } from "./classifieds.write-model";

type ClassifiedRow = Database["public"]["Tables"]["classifieds"]["Row"];
type LocationRow = Database["public"]["Tables"]["locations"]["Row"];

type ClassifiedSellerRow = {
  name?: string | null;
  avatar_url?: string | null;
};

type ClassifiedCategoryRow = { slug?: string | null };

export type ClassifiedReadRow = ClassifiedRow & {
  seller?: ClassifiedSellerRow | null;
  territory?: Pick<
    LocationRow,
    "id" | "name" | "slug" | "type" | "parent_id" | "geographic_path"
  > | null;
  classified_categories?: ClassifiedCategoryRow | null;
  classified_subcategories?: ClassifiedCategoryRow | null;
};

export const CLASSIFIED_READ_SELECT = `
  *,
  seller:profiles!seller_id (
    name,
    avatar_url
  ),
  territory:locations!fk_classifieds_location_id (
    id,
    name,
    slug,
    type,
    parent_id,
    geographic_path
  ),
  classified_categories(slug),
  classified_subcategories(slug)
`;

function ensureStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) =>
      typeof item === "string" ? resolveMediaAssetSource(item) : null,
    )
    .filter((item): item is string => item !== null);
}

function mapTerritory(row: ClassifiedReadRow): ClassifiedTerritory {
  if (
    !row.location_id ||
    !row.territory ||
    row.territory.id !== row.location_id
  ) {
    throw new Error(`Classified ${row.id} has no canonical territory`);
  }

  return {
    id: row.territory.id,
    name: row.territory.name,
    slug: row.territory.slug,
    type: row.territory.type,
    parent_id: row.territory.parent_id,
    geographic_path: row.territory.geographic_path,
  };
}

function mapStatus(value: string): ClassifiedStatusValue {
  if (!CLASSIFIED_STATUS_VALUES.includes(value as ClassifiedStatusValue)) {
    throw new Error(`Classified status is invalid: ${value}`);
  }

  return value as ClassifiedStatusValue;
}

export function mapClassifiedReadModel(row: ClassifiedReadRow): ClassifiedData {
  const territory = mapTerritory(row);
  const status = mapStatus(row.status);

  return {
    id: row.id,
    title: row.title,
    description: row.description ?? "",
    price:
      row.price !== null && Number.isFinite(row.price) && row.price >= 0
        ? row.price
        : null,
    category: row.category ?? "",
    condition: row.condition ?? "",
    // Leitura fala o mesmo contrato da escrita (onda 31): alem de
    // descartar nao-strings, a lista exibida respeita o teto de
    // fotos declarado pelo modulo — linha legada com mais fotos
    // mostra as primeiras dentro do teto, nunca a lista crua.
    photos: ensureStringArray(row.photos).slice(
      0,
      CLASSIFIED_PHOTOS_MAX_COUNT,
    ),
    seller_id: row.seller_id,
    seller_name: row.seller?.name ?? undefined,
    seller_avatar: row.seller?.avatar_url ?? undefined,
    slug: row.slug ?? undefined,
    public_id: row.public_id ?? undefined,
    category_id: row.category_id ?? undefined,
    subcategory_id: row.subcategory_id ?? undefined,
    location_id: row.location_id,
    territory,
    category_slug: row.classified_categories?.slug ?? undefined,
    subcategory_slug: row.classified_subcategories?.slug ?? undefined,
    status,
    is_active: row.is_active ?? status === CLASSIFIED_STATUS.ACTIVE,
    is_featured: row.is_featured ?? false,
    latitude: row.latitude,
    longitude: row.longitude,
    reach: row.reach ?? undefined,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
