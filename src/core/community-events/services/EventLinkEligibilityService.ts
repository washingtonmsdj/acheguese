import { eventsReadService } from "@/core/community-events/services/EventReadService";
import { logger } from "@/shared/utils/logger";

export class EventLinkEligibilityService {
  /**
   * Elegível somente se o evento existe e está vigente (upcoming/ongoing),
   * julgamento único de `getPublicEventByIdStrict` (SSOT de frescor).
   *
   * Erro de leitura NÃO é inelegibilidade: propaga para o chamador
   * distinguir "não foi possível verificar" de "evento não público".
   * A postura continua fail-closed — o throw acontece antes de qualquer
   * escrita do consumidor, nenhum link é criado sem verificação.
   */
  static async isCommunityLinkEligible(eventId: string): Promise<boolean> {
    try {
      const event = await eventsReadService.getPublicEventByIdStrict(eventId);

      return event !== null;
    } catch (error) {
      logger.warn("Event community link eligibility check failed", {
        eventId,
        error,
      });
      throw error;
    }
  }
}
