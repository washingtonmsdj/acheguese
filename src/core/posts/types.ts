/**
 * PostService Types - SSOT Territorial
 *
 * Tipos TypeScript para o serviço de posts.
 */

import type { ProfileSummary } from "@/core/profiles/views/ProfileSummary";
import type { PostType } from "./postTypes";

export type { PostType } from "./postTypes";

export interface Post {
  id: string;
  author_profile_id: string;
  type: PostType;
  content: string;
  image_url?: string;
  video_url?: string;
  location_id?: string;
  location?: { id: string; name: string; type?: string; parent_id?: string };
  reach?: "street" | "neighborhood" | "city";
  likes_count: number;
  comments_count: number;
  /** Estado do viewer (perfil ativo), preenchido na leitura do feed. */
  is_liked?: boolean;
  is_saved?: boolean;
  created_at: string;
  updated_at: string;
  content_intent?: string;
  display_format?: string;
  distribution_channels?: string[];
  content_payload?: Record<string, unknown>;
  category?: string;
  hidden?: boolean;

  // Autor normalizado na leitura do feed (onda 31): display_name ?? name
  // (regra SSOT de Profile.ts), avatar e selo do author_profile do JOIN.
  author_name?: string;
  author_avatar?: string;
  is_verified_resident?: boolean;
  author_profile?: {
    id: string;
    name?: string | null;
    display_name?: string | null;
    avatar_url?: string | null;
    verified?: boolean | null;
  } | null;

  // Relacionamentos
  profile?: ProfileSummary;
}

export interface FeedParams {
  // Filtro territorial canônico
  location_id?: string;
  location_ids?: string[];
  district_filter?: boolean;
  city_filter?: boolean;
  includeStreetReach?: boolean;

  // Contexto do feed
  /**
   * Perfil viewer dono de `is_liked`/`is_saved`: id explícito, `null`
   * para anônimo, ou omitido para resolver o perfil ativo na leitura.
   */
  viewer_profile_id?: string | null;
  // Paginação
  cursor?: string;
  limit?: number;
}

export interface FeedResult {
  posts: Post[];
  nextCursor?: string;
  hasMore: boolean;
}

export interface CreatePostData {
  type: PostType;
  content: string;
  location_id: string;
  reach?: "street" | "neighborhood" | "city";
  images?: string[];
  tags?: string[];
  content_intent?: string;
  display_format?: string;
  distribution_channels?: string[];
  content_payload?: Record<string, unknown>;
}

export interface UpdatePostData {
  content: string;
}

export interface PostStats {
  likes_count: number;
  comments_count: number;
}

export interface PaginationParams {
  limit?: number;
  offset?: number;
  cursor?: string;
}

// ============================================================================
// POLL TYPES
// ============================================================================

export interface Poll {
  id: string;
  post_id: string;
  question: string;
  options: PollOption[];
  total_votes: number;
  /** NULL = sem prazo de votacao (nunca inventar a partir de created_at). */
  expires_at: string | null;
  created_at: string;
  updated_at: string;
  allow_multiple_choice: boolean;
  allow_comments: boolean;
  user_voted: boolean;
  user_vote_option_id?: string;
}

export interface PollOption {
  id: string;
  poll_id: string;
  text: string;
  position: number;
  votes: number;
  created_at: string;
}


export class PostError extends Error {
  code: string;
  status?: number;

  constructor(message: string, code: string, status?: number) {
    super(message);
    this.name = "PostError";
    this.code = code;
    this.status = status;
  }
}
