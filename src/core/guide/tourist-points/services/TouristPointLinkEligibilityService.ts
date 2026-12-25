import { TouristPointQueryService } from "@/core/guide/tourist-points/services/TouristPointQueryService";
import { TOURIST_POINT_STATUS } from "@/core/guide/tourist-points/types";
import { logger } from "@/shared/utils/logger";

export class TouristPointLinkEligibilityService {
  /**
   * Erro de leitura NÃO é inelegibilidade: propaga para o chamador
   * distinguir "não foi possível verificar" de "não público".
   * Fail-closed preservado: o throw ocorre antes de qualquer escrita
   * do consumidor, nenhum link é criado sem verificação.
   * Ausência real (leitura strict devolve null) continua `false`.
   */
  static async isCommunityLinkEligible(touristPointId: string): Promise<boolean> {
    try {
      const touristPoint = await TouristPointQueryService.getByIdStrict(touristPointId);

      return touristPoint?.status === TOURIST_POINT_STATUS.PUBLISHED;
    } catch (error) {
      logger.warn("Tourist point community link eligibility check failed", {
        touristPointId,
        error,
      });
      throw error;
    }
  }
}
