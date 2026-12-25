import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";

/**
 * Read model canônico para expansão territorial por IDs.
 *
 * Usa a RPC pública existente, que percorre a hierarquia por parent_id e retorna
 * somente UUIDs. Evita carregar rows completas de locations e count exact quando
 * o consumidor precisa apenas expandir um filtro territorial.
 */
export class LocationHierarchyReadService {
  static async getDescendantIds(locationId: string): Promise<string[]> {
    if (typeof locationId !== "string" || locationId.trim() === "") {
      throw new Error(
        "[LocationHierarchyReadService] location_id é obrigatório para expandir o território",
      );
    }

    const { data, error } = await supabase.rpc(
      "rpc_get_location_descendants_ids",
      { p_location_id: locationId },
    );

    if (error) {
      logger.error(
        "[LocationHierarchyReadService] Failed to resolve descendant ids",
        error,
        { location_id: locationId },
      );
      throw error;
    }

    // Erro != vazio: payload ausente/malformado sem `error` não é "território
    // sem descendentes" — é resposta inválida e deve falhar fechado, senão o
    // consumidor estreita o filtro em silêncio e some com resultados reais.
    if (
      !Array.isArray(data) ||
      data.some((id) => typeof id !== "string" || id.trim() === "")
    ) {
      const invalid = new Error(
        "[LocationHierarchyReadService] Resposta inválida ao expandir território: esperado array de IDs",
      );
      logger.error(invalid.message, invalid, { location_id: locationId });
      throw invalid;
    }

    return data;
  }
}
