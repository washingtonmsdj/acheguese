export type ActiveBanStatus = boolean;
export type UserSubscriptionLike = {
  active?: boolean | null;
  plan_type?: string | null;
  expires_at?: string | null;
} | null;
export type BusinessRow = {
  /** business_data.id: identidade canonica das extensoes da empresa. */
  id: string;
  /** profiles.id: identidade de rota/autoridade multi-profile. */
  profile_id: string;
  business_name: string;
  metadata?: { logo_url?: string | null } | null;
  logo?: string | null;
  category?: string | null;
  rating?: number | null;
  profiles?: { neighborhood?: string | null; city?: string | null } | null;
  is_verified?: boolean | null;
  verified?: boolean | null;
  slug?: string | null;
  status?: string | null;
  geographic_path?: string | null;
  is_premium?: boolean | null;
  aberto?: boolean | null;
  description?: string | null;
};
export type RecentProfileRow = {
  id: string;
  name: string | null;
  username: string | null;
  avatar_url: string | null;
  created_at: string;
};
export type ProfileFilterRow = {
  id: string;
  user_id: string;
  created_at: string;
  profile_type: string;
  is_public?: boolean | null;
  username?: string | null;
  name?: string | null;
  display_name?: string | null;
};
export type UserListRow = {
  id: string;
  name: string;
  avatar_url?: string | null;
  is_active?: boolean | null;
  is_suspended?: boolean | null;
  suspended_at?: string | null;
  suspension_reason?: string | null;
  suspended_until?: string | null;
  verified?: boolean | null;
  reputation?: number | null;
};
export type ProfileIdRow = { id: string };
export type PassengerRatingRow = {
  id: string;
  name: string | null;
  avatar_url: string | null;
  passenger_rating: number | null;
  passenger_trust_level: string | null;
  passenger_completed_rides: number | null;
};
