import type { LucideIcon } from "lucide-react";
import type { ProvenanceVerdict } from "@/core/business/dataProvenance";

export interface Business {
  readonly id: string;
  readonly business_data_id?: string;
  readonly name: string;
  readonly slug?: string;
  readonly category: string;
  readonly subcategoria?: string;
  readonly rating: number;
  readonly reviews: number;
  readonly distance: string;
  readonly walkTime: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly premium: boolean;
  /** Tri-estado SSOT (onda 21): null = horario nao informado, nunca "Fechado". */
  readonly isOpen: boolean | null;
  readonly statusText?: string;
  readonly neighborRecs: number;
  readonly favoritesCount: number;
  readonly lastVisit: string;
  readonly coords: {
    readonly lat: number;
    readonly lng: number;
  };
  readonly phone?: string;
  readonly whatsapp?: string;
  readonly email?: string;
  readonly website?: string;
  readonly logoUrl?: string | null;
  readonly is_premium?: boolean;
  readonly is_verified?: boolean;
  /** Veredito da proveniência que sustenta (ou derruba) o selo. */
  readonly provenance_verdict?: ProvenanceVerdict;
  readonly isFeatured?: boolean;
  readonly geographic_path?: string | null;
  readonly horario_funcionamento?: Record<
    string,
    { open: string; close: string; closed?: boolean } | { closed: true; open?: string; close?: string }
  >;
  /** Flags canônicas do modelo (`tem_delivery`/`aceita_pix`), p/ filtro/tag. */
  readonly hasDelivery?: boolean;
  readonly acceptsPix?: boolean;
  readonly formas_pagamento?: readonly string[];
  readonly especialidades?: readonly string[];
  readonly facilidades?: readonly string[];
  readonly modos_atendimento?: readonly string[];
  readonly distanceMeters?: number;
  readonly createdAt?: string;
}

export interface Category {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly count?: string;
  readonly iconColor: string;
  readonly bg: string;
  readonly slug: string;
}

export interface QuickFilter {
  readonly id: string;
  readonly label: string;
  readonly icon: LucideIcon;
}

// Sem "distance": a landing não tem distância provada por empresa
// (ver businessSortOptions.ts); oferecer "Mais próximas" seria falso.
export type BusinessSortOption =
  | "relevance"
  | "recommendations"
  | "rating"
  | "recent";
