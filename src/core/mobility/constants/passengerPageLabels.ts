/**
 * Labels e textos da página de passageiro
 * Centralização para facilitar i18n e manutenção
 * SSOT: Single Source of Truth para todos os textos da UI
 */

export const PASSENGER_PAGE_LABELS = {
  // Header
  HEADER_TITLE: "Viagens",
  BUTTON_BACK: "Voltar",

  // Tabs
  TAB_ACTIVE: "Ativas",
  TAB_HISTORY: "Histórico",
  TAB_SECURITY: "SOS",

  // Pedido
  ORDER_TITLE: "Do que você precisa?",
  ORDER_RIDE: "Corrida",
  ORDER_RIDE_HINT: "De carro, com motorista verificado",
  ORDER_DELIVERY: "Entrega",
  ORDER_DELIVERY_HINT: "Alguém busca e leva para você",

  // Rating Alert
  RATING_ALERT_TITLE: "Avalie sua viagem",
  RATING_ALERT_SUBTITLE: (count: number) => `${count} viagem(ns) aguardando`,
  RATING_ALERT_BADGE: "+Pontos",

  // Active Rides - Empty State
  ACTIVE_EMPTY_TITLE: "Nada em andamento",
  ACTIVE_EMPTY_SUBTITLE: "Quando você pedir, o andamento aparece aqui.",

  // Active Rides - Searching Driver
  SEARCHING_TITLE: "Procurando motorista",
  SEARCHING_SUBTITLE: "Avisamos você assim que alguém aceitar.",
  SEARCHING_DELIVERY_TITLE: "Procurando entregador",
  SEARCHING_CANCEL_BUTTON: "Cancelar pedido",
  SEARCHING_ROUTE_SEPARATOR: "para",

  // Error States
  ERROR_TITLE: "Erro ao carregar viagens",
  ERROR_DESCRIPTION: "Verifique sua conexão e tente novamente.",
  ERROR_UNKNOWN: "Erro desconhecido",

  // Toast Messages
  TOAST_OPENING_CHAT: "Abrindo chat com motorista...",

  // Aria Labels
  ARIA_BACK_BUTTON: "Voltar",
} as const;

export type PassengerPageLabel = keyof typeof PASSENGER_PAGE_LABELS;
