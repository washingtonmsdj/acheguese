/**
 * Labels e textos da página de busca de motorista
 * Centralização para facilitar i18n e manutenção
 * SSOT: Single Source of Truth para todos os textos da UI
 */

import { formatBrl } from "@/shared/utils/currency";

export const BUSCANDO_MOTORISTA_PAGE_LABELS = {
  // Search Status
  SEARCH_TITLE: "Buscando motorista...",
  SEARCH_SUBTITLE: "Aguarde enquanto encontramos o mais próximo",

  // Route Labels
  ROUTE_ORIGIN_LABEL: "Origem",
  ROUTE_DESTINATION_LABEL: "Destino",
  ROUTE_ORIGIN_DEFAULT: "Origem não informada",
  ROUTE_DESTINATION_DEFAULT: "Destino não informado",

  // Price
  PRICE_LABEL: "Valor estimado",
  PRICE_FORMAT: formatBrl,

  // Load states (erro ≠ corrida inexistente ≠ buscando)
  LOAD_ERROR_TITLE: "Não foi possível carregar a corrida",
  LOAD_ERROR_SUBTITLE: "Verifique sua conexão e tente novamente.",
  NOT_FOUND_TITLE: "Corrida não encontrada",
  NOT_FOUND_SUBTITLE: "Esta solicitação não existe ou não está mais disponível.",
  BUTTON_RETRY: "Tentar novamente",

  // Actions
  BUTTON_CANCEL: "Cancelar solicitação",
  BUTTON_BACK: "Voltar",

  // Map Legend
  LEGEND_ORIGIN: "Origem",
  LEGEND_DESTINATION: "Destino",

  // Toast Messages
  TOAST_DRIVER_FOUND: "Motorista encontrado!",

  // Console Logs (para debug)
  LOG_NO_ROUTE: "[BuscandoMotoristaPage] Nenhuma rota retornada",
  LOG_ROUTE_SUCCESS: "[BuscandoMotoristaPage] Rota real carregada com sucesso",
  LOG_ROUTE_ERROR: "[BuscandoMotoristaPage] Erro ao carregar rota real:",

  // Aria Labels
  ARIA_BACK_BUTTON: "Voltar",
} as const;

export type BuscandoMotoristaPageLabel = keyof typeof BUSCANDO_MOTORISTA_PAGE_LABELS;
