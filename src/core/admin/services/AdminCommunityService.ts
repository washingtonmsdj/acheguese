import { ProfessionalService } from "@/core/professional/services/ProfessionalService";
import type { Professional } from "@/core/professional/types";
import { logger } from "@/shared/utils/logger";

class AdminCommunityService {
  /**
   * Leitura exaustiva para moderação (AdminServicos): pagina pelo
   * contrato paginado do dono (`getProfessionalsList`) até esgotar
   * (`nextPage === undefined`).
   *
   * Erro em qualquer página PROPAGA (onda 309A): devolver [] fazia a
   * tela afirmar "Nenhum resultado" sem nada ter sido lido — fila de
   * moderação limpa inventada. [] só quando a leitura concluiu vazia.
   * O ack de paginação também é conferido: página malformada,
   * profissional sem id ou duplicado entre páginas e `nextPage` que
   * não avança (loop infinito de leitura) lançam em vez de montar
   * lista parcial/duplicada disfarçada de completa.
   */
  async getAllProfessionals(): Promise<Professional[]> {
    try {
      const professionals: Professional[] = [];
      const seenIds = new Set<string>();
      let pageParam = 0;

      for (;;) {
        const { professionals: page, nextPage } =
          await ProfessionalService.getProfessionalsList({ pageParam });

        if (!Array.isArray(page)) {
          throw new Error(
            "AdminCommunityService: página de profissionais malformada",
          );
        }
        for (const professional of page) {
          const id = professional?.id;
          if (typeof id !== "string" || id.trim() === "") {
            throw new Error(
              "AdminCommunityService: profissional sem id na listagem",
            );
          }
          if (seenIds.has(id)) {
            throw new Error(
              `AdminCommunityService: profissional duplicado entre páginas (${id})`,
            );
          }
          seenIds.add(id);
          professionals.push(professional);
        }

        if (nextPage === undefined) return professionals;
        if (!Number.isSafeInteger(nextPage) || nextPage <= pageParam) {
          throw new Error(
            `AdminCommunityService: nextPage não avança (${String(nextPage)} após ${pageParam})`,
          );
        }
        pageParam = nextPage;
      }
    } catch (error) {
      logger.error("Error fetching professionals", error as Error);
      throw error;
    }
  }
}

export const adminCommunityService = new AdminCommunityService();
