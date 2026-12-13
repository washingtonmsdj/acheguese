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
}
