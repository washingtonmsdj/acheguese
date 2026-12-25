/**
 * Cor de cada categoria de empresa.
 *
 * O valor é um assunto da identidade ("o morro tem cor"): a cor em si, clara e
 * escura, mora em `core/community-feed/styles/communityIdentity.css`
 * ([data-subject]). Mapa, lista e página da empresa leem daqui, então a mesma
 * categoria tem sempre a mesma cor.
 */
import {
  normalizeBusinessCategoryId,
  type BusinessCategory,
} from "@/shared/taxonomy/businessCategories";
import { getRequiredRecordValue } from "@/shared/utils/recordLookup";

export const BUSINESS_CATEGORY_SUBJECT: Record<BusinessCategory, string> = {
  restaurante: "alerta",
  mercado: "recomendacao",
  farmacia: "desapego",
  saude: "favor",
  educacao: "evento",
  servicos: "pergunta",
  lazer: "achados",
  outros: "civic_report",
};

export function getBusinessCategorySubject(category: unknown): string {
  return getRequiredRecordValue(
    BUSINESS_CATEGORY_SUBJECT,
    normalizeBusinessCategoryId(category),
    BUSINESS_CATEGORY_SUBJECT.outros,
  );
}
