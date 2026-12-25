import { supabase } from "@/integrations/supabase";
import { isValidSlug } from "@/shared/validation/validators/common.validators";
import {
  RESIDENTIAL_LOCALITY_STATUS,
  type ResidentialLocalityStatus,
} from "@/core/location/types/residentialLocality";

export interface ResidentialLocality {
  id: string;
  city_location_id: string;
  slug: string;
  name: string;
  status: ResidentialLocalityStatus;
  source: string;
  aliases: string[];
  metadata: Record<string, unknown>;
}


function requiredText(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Invalid residential locality payload: ${field}`);
  }
  return value.trim();
}

function toResidentialLocality(
  row: unknown,
  cityLocationId: string,
): ResidentialLocality {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    throw new Error("Invalid residential locality payload: row");
  }
  const record = row as Record<string, unknown>;

  const slug = requiredText(record.slug, "slug");
  if (!isValidSlug(slug)) {
    throw new Error("Invalid residential locality payload: slug");
  }
  if (record.status !== RESIDENTIAL_LOCALITY_STATUS.ACTIVE) {
    throw new Error("Invalid residential locality payload: status");
  }
  const cityId = requiredText(record.city_location_id, "city_location_id");
  if (cityId !== cityLocationId) {
    throw new Error("Invalid residential locality payload: city_location_id");
  }

  let aliases: string[] = [];
  if (record.aliases != null) {
    if (!Array.isArray(record.aliases)) {
      throw new Error("Invalid residential locality payload: aliases");
    }
    aliases = [
      ...new Set(record.aliases.map((alias) => requiredText(alias, "aliases"))),
    ];
  }

  let metadata: Record<string, unknown> = {};
  if (record.metadata != null) {
    if (typeof record.metadata !== "object" || Array.isArray(record.metadata)) {
      throw new Error("Invalid residential locality payload: metadata");
    }
    metadata = record.metadata as Record<string, unknown>;
  }

  return {
    id: requiredText(record.id, "id"),
    city_location_id: cityId,
    slug,
    name: requiredText(record.name, "name"),
    status: RESIDENTIAL_LOCALITY_STATUS.ACTIVE,
    source: requiredText(record.source, "source"),
    aliases,
    metadata,
  };
}

const RESIDENTIAL_LOCALITY_COLUMNS =
  "id,city_location_id,slug,name,status,source,aliases,metadata";
const PAGE_SIZE = 1000;

export class ResidentialLocalityService {
  async listActiveByCity(cityLocationId: string): Promise<ResidentialLocality[]> {
    const cityId = requiredText(cityLocationId, "city_location_id");

    // Paginação completa: sem range, o PostgREST trunca em 1000 linhas
    // silenciosamente. Ordem name+id é determinística entre páginas.
    const rows: unknown[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("residential_localities" as never)
        .select(RESIDENTIAL_LOCALITY_COLUMNS)
        .eq("city_location_id", cityId)
        .eq("status", RESIDENTIAL_LOCALITY_STATUS.ACTIVE)
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (error) {
        // Erro nunca é lista vazia: tabela ausente/falha de leitura não
        // significa "cidade sem localidades" (consumidor decide fallback).
        throw new Error(
          `Failed to load residential localities: ${String(error.message ?? error.code ?? "unknown error")}`,
        );
      }
      if (!Array.isArray(data)) {
        throw new Error("Invalid residential locality payload: data");
      }
      rows.push(...data);
      if (data.length < PAGE_SIZE) break;
    }

    const localities = rows.map((row) => toResidentialLocality(row, cityId));
    const seenIds = new Set<string>();
    for (const locality of localities) {
      if (seenIds.has(locality.id)) {
        throw new Error("Invalid residential locality payload: duplicate id");
      }
      seenIds.add(locality.id);
    }

    return localities;
  }
}

export const residentialLocalityService = new ResidentialLocalityService();
