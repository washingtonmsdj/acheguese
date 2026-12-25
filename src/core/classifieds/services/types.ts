/** Canonical domain contracts for Classifieds. */

import type {
  ClassifiedOwnerStatus,
  ClassifiedStatusValue,
} from "../constants/statuses";

export interface ClassifiedTerritory {
  id: string;
  name: string;
  slug: string;
  type: string;
  parent_id: string | null;
  geographic_path: string;
}

export interface ClassifiedData {
  id: string;
  title: string;
  description: string;
  price: number | null;
  category: string;
  condition: string;
  photos: string[];
  seller_id: string;
  seller_name?: string;
  seller_avatar?: string;
  slug?: string;
  public_id?: string;
  category_id?: string;
  subcategory_id?: string;
  location_id: string;
  territory: ClassifiedTerritory;
  category_slug?: string;
  subcategory_slug?: string;
  status: ClassifiedStatusValue;
  is_active: boolean;
  is_featured: boolean;
  latitude: number | null;
  longitude: number | null;
  reach?: string;
  created_at: string;
  updated_at: string;
}

export interface CreateClassifiedInput {
  title: string;
  description: string;
  price: number | null;
  category: string;
  condition: string;
  photos: string[];
  location_id: string;
  category_id?: string;
  subcategory_id?: string;
  /**
   * Visibilidade escolhida na criacao: "inactive" salva como
   * rascunho. Ausente = "active" (comportamento historico).
   * "sold"/"pending"/"rejected" nao nascem na criacao.
   */
  status?: "active" | "inactive";
}

export interface UpdateClassifiedInput
  extends Omit<Partial<CreateClassifiedInput>, "status"> {
  status?: ClassifiedOwnerStatus;
}

export interface NeighborhoodWithClassifiedCount {
  location_id: string;
  location_name: string;
  location_slug: string;
  count: number;
}

export interface SellerWithAds {
  id: string;
  name: string;
  avatar_url: string | null;
  territory_name: string;
  active_ads_count: number;
  featured_ads: ClassifiedData[];
}

export type ClassifiedCondition = "new" | "like_new" | "good" | "fair" | "poor";

export type ClassifiedStatus = ClassifiedStatusValue;
