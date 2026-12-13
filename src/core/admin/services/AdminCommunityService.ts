import { ProfessionalService } from "@/core/professional/services/ProfessionalService";
import type { Professional } from "@/core/professional/types";
import { logger } from "@/shared/utils/logger";

class AdminCommunityService {
  /**
   * Leitura exaustiva (admin onda 20): o nome promete TODOS os
   * profissionais, mas a consulta delegada antiga
   * (`getProfessionals`) devolve so a primeira pagina do contrato
   * de listagem publica — `PAGINATION.DEFAULT_LIMIT` = 20 linhas.
   * A tela AdminServicos recebia no maximo 20 profissionais e o
   * restante sumia do diretorio em silencio. Agora pagina pelo
   * contrato paginado do dono (`getProfessionalsList`) ate
   * esgotar (`nextPage === undefined`). Erro em qualquer pagina
   * preserva a postura historica: registra e devolve [] —
   * nenhuma lista parcial disfarcada de completa.
   */
  async getAllProfessionals(): Promise<Professional[]> {
    try {
      const professionals: Professional[] = [];
      let pageParam = 0;

      for (;;) {
        const { professionals: page, nextPage } =
          await ProfessionalService.getProfessionalsList({ pageParam });
        professionals.push(...page);
        if (nextPage === undefined) return professionals;
        pageParam = nextPage;
      }
    } catch (error) {
      logger.error("Error fetching professionals", error as Error);
      return [];
    }
  }
}

export const adminCommunityService = new AdminCommunityService();
