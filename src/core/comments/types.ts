/**
 * CommentService Types - GATE 4A FASE 2
 *
 * Tipos TypeScript para o serviço de comentários
 */

import type { ProfileSummary } from "@/core/profiles/views/ProfileSummary";

export interface Comment {
  id: string;
  post_id: string;
  author_profile_id: string;
  content: string;
  parent_id?: string | null;
  likes_count: number;
  is_liked?: boolean;
  created_at: string;
  updated_at: string;

  // Relacionamentos
  profile?: ProfileSummary;
}

export interface CommentWithReplies extends Comment {
  replies: CommentWithReplies[];
}

export interface CreateCommentData {
  content: string;
  parent_id?: string | null;
}

export interface UpdateCommentData {
  content?: string;
}

export interface CommentStats {
  likes_count: number;
  replies_count: number;
}

export interface CommentsPageParams {
  limit?: number;
  /** Cursor opaco devolvido em `nextCursor` da página anterior. */
  cursor?: string | null;
}

export interface CommentsPage {
  comments: CommentWithReplies[];
  /** `null` quando não há mais comentários além desta página. */
  nextCursor: string | null;
}

/**
 * Erro de domínio único de comentários. `status` é o mesmo nome do núcleo
 * `getErrorDetails` (friendlyError) — sem nome paralelo.
 */
export class CommentError extends Error {
  code: string;
  status?: number;

  constructor(message: string, code: string, status?: number) {
    super(message);
    this.name = "CommentError";
    this.code = code;
    this.status = status;
    Object.setPrototypeOf(this, CommentError.prototype);
  }
}
