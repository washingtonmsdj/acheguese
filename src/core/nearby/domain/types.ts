import type { BusinessHours } from "@/core/business/types/Business";

export interface NearbyBusiness {
  id: string;
  name: string;
  category: string;
  /** null = distância desconhecida; nunca 0 inventado. */
  distanceMeters: number | null;
  latitude: number;
  longitude: number;
  canonicalUrl: string;
  neighborhood?: string;
  city?: string;
  logo?: string;
  rating: number;
  verified: boolean;
  /** Ausente = horário desconhecido; nunca afirmar aberto/fechado. */
  openingHours?: BusinessHours;
}
