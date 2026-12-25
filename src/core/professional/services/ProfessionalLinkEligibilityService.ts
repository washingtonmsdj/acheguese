import { ProfessionalService } from "@/core/professional/services/ProfessionalService";
import { logger } from "@/shared/utils/logger";

export class ProfessionalLinkEligibilityService {
  /**
   * Erro de leitura NÃO é inelegibilidade: propaga para o chamador
   * distinguir "não foi possível verificar" de "não público".
   * Fail-closed preservado: o throw ocorre antes de qualquer escrita
   * do consumidor, nenhum link é criado sem verificação.
   * Ausência real (leitura strict devolve null) continua `false`.
   */
  static async isCommunityLinkEligible(professionalId: string): Promise<boolean> {
    try {
      const professional =
        await ProfessionalService.getProfessionalLinkEligibilitySnapshot(professionalId);

      return Boolean(
        professional &&
          professional.is_accepting_clients &&
          professional.visibility === "public_listed",
      );
    } catch (error) {
      logger.warn("Professional community link eligibility check failed", {
        professionalId,
        error,
      });
      throw error;
    }
  }
}
