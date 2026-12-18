import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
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

function toResidentialLocality(row: Record<string, unknown>): ResidentialLocality {
  return {
    id: String(row.id),
    city_location_id: String(row.city_location_id),
    slug: String(row.slug),
    name: String(row.name),
    status: row.status as ResidentialLocality["status"],
    source: String(row.source),
    aliases: Array.isArray(row.aliases) ? (row.aliases as string[]) : [],
    metadata: (row.metadata as Record<string, unknown>) ?? {},
  };
}

const RESIDENTIAL_LOCALITY_COLUMNS =
  "id,city_location_id,slug,name,status,source,aliases,metadata";
const PAGE_SIZE = 1000;

export class ResidentialLocalityService {
  async listActiveByCity(cityLocationId: string): Promise<ResidentialLocality[]> {
    if (!cityLocationId) return [];

    // Paginação completa: sem range, o PostgREST trunca em 1000 linhas
    // silenciosamente. Ordem name+id é determinística entre páginas.
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("residential_localities" as never)
        .select(RESIDENTIAL_LOCALITY_COLUMNS)
        .eq("city_location_id", cityLocationId)
        .eq("status", RESIDENTIAL_LOCALITY_STATUS.ACTIVE)
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (!error) {
        const page = (data ?? []) as unknown as Record<string, unknown>[];
        rows.push(...page);
        if (page.length < PAGE_SIZE) break;
        continue;
      }

      const message = String(error.message ?? "");
      const relationMissing =
        error.code === "PGRST205" ||
        error.code === "42P01" ||
        message.includes("Could not find the table 'public.residential_localities'") ||
        message.toLowerCase().includes("relation \"public.residential_localities\" does not exist");

      if (relationMissing && from === 0) {
        logger.warn(
          "[ResidentialLocalityService] residential_localities table not available yet; returning empty list",
        );
        return [];
      }

      throw new Error(`Failed to load residential localities: ${message}`);
    }

    return rows.map(toResidentialLocality);
  }
}

export const residentialLocalityService = new ResidentialLocalityService();
