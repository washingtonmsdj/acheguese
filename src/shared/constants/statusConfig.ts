import { RIDE_STATUS, ALERT_STATUS } from "@/shared/types/constants";
/**
 * Configurações de status e urgência para posts de zeladoria/cívicos
 *
 * @module statusConfig
 *
 * @note CORRIGIDO: Renomeado de PostStatus para CivicPostStatus
 * para evitar conflito com PostStatus em global.constants.ts
 */

// Status para posts de zeladoria/cívicos
export type CivicPostStatus =
  | "pending"
  | "in_progress"
  | "resolved"
  | "rejected";
export type PostStatus = CivicPostStatus;
export type PostUrgency = "low" | "medium" | "high" | "critical";

export interface StatusConfig {
  label: string;
  color: string;
}

// Cores calibradas pro card de post (fundo escuro fixo #10191d): o selo
// usa a tinta de 12,5% da própria cor e precisa de WCAG AA (4.5:1) —
// azul/vermelho -500 e cinza -500 ficavam em 3.26–4.24:1; os equivalentes
// -400 ficam em 5.44–5.74:1 (onda de acessibilidade 5).
export const STATUS_CONFIG: Record<CivicPostStatus, StatusConfig> = {
  pending: {
    label: "Pendente",
    color: "#F59E0B",
  },
  in_progress: {
    label: "Em Andamento",
    color: "#60A5FA",
  },
  resolved: {
    label: "Resolvido",
    color: "#10B981",
  },
  rejected: {
    label: "Rejeitado",
    color: "#F87171",
  },
} as const;

export const URGENCY_CONFIG: Record<PostUrgency, StatusConfig> = {
  low: {
    label: "Baixa",
    color: "#9CA3AF",
  },
  medium: {
    label: "Média",
    color: "#F59E0B",
  },
  high: {
    label: "Alta",
    color: "#F97316",
  },
  critical: {
    label: "Crítica",
    color: "#F87171",
  },
} as const;
