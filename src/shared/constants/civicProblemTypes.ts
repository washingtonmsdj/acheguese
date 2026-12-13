/**
 * Configurações de tipos de problemas cívicos (zeladoria)
 *
 * @module civicProblemTypes
 */

import {
  Construction,
  AlertTriangle,
  Lightbulb,
  Trash2,
  TreePine,
  Droplets,
  AlertCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
export type CivicProblemType =
  | "buraco"
  | "iluminacao"
  | "lixo"
  | "arvore"
  | "esgoto"
  | "calcada"
  | "outro";

export interface CivicProblemConfig {
  label: string;
  icon: LucideIcon;
  color: string;
}

// Cores calibradas pro card de post (fundo escuro fixo #10191d): o selo
// usa a tinta de 12,5% da própria cor e precisa de WCAG AA (4.5:1).
// Vermelho/azul -500, esmeralda -600 e cinza -500 ficavam em 3.26–4.24:1;
// os equivalentes -400 ficam em 5.44–7.32:1 (onda de acessibilidade 5).
export const CIVIC_PROBLEM_TYPES: Record<CivicProblemType, CivicProblemConfig> =
  {
    buraco: {
      label: "Buraco na Rua",
      icon: AlertTriangle,
      color: "#F87171",
    },
    iluminacao: {
      label: "Iluminação Pública",
      icon: Lightbulb,
      color: "#F59E0B",
    },
    lixo: {
      label: "Acúmulo de Lixo",
      icon: Trash2,
      color: "#10B981",
    },
    arvore: {
      label: "Poda de Árvore",
      icon: TreePine,
      color: "#34D399",
    },
    esgoto: {
      label: "Esgoto/Vazamento",
      icon: Droplets,
      color: "#60A5FA",
    },
    calcada: {
      label: "Calçada Danificada",
      icon: Construction,
      color: "#F97316",
    },
    outro: {
      label: "Outro",
      icon: AlertCircle,
      color: "#9CA3AF",
    },
  } as const;
