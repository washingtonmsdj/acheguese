import { CLASSIFIED_STATUS } from "@/core/classifieds/constants/statuses";
import { getClassifiedById } from "@/core/classifieds/services/classifieds.queries";
import { logger } from "@/shared/utils/logger";

export class ClassifiedLinkEligibilityService {
  /**
   * Erro de leitura NÃO é inelegibilidade: propaga para o chamador
   * distinguir "não foi possível verificar" de "não público".
   * Fail-closed preservado: o throw ocorre antes de qualquer escrita
   * do consumidor, nenhum link é criado sem verificação.
   * Ausência real (leitura strict devolve null) continua `false`.
   */
  static async isCommunityLinkEligible(classifiedId: string): Promise<boolean> {
    try {
      const classified = await getClassifiedById(classifiedId);

      return Boolean(
        classified &&
          classified.is_active &&
          classified.status === CLASSIFIED_STATUS.ACTIVE,
      );
    } catch (error) {
      logger.warn("Classified community link eligibility check failed", {
        classifiedId,
        error,
      });
      throw error;
    }
  }
}
