/**
 * Comment queries — SSOT canônico
 *
 * Responsabilidade: Operações de leitura (buscar, listar, contar)
 */

import { supabase } from "@/integrations/supabase";
import { profileService } from "@/core/profiles/services/ProfileService";
import { trackError } from "@/shared/utils/errorTracking";
import { NIL_UUID } from "@/shared/constants/identity";
import type {
  Comment,
  CommentsPage,
  CommentsPageParams,
  CommentWithReplies,
} from "../types";
import type { AdminSupabaseClient } from "@/core/admin/types/adminDatabase.types";
import { createProfileSummary } from "@/core/profiles/views/ProfileSummary";
import { sanitizePostCount } from "@/shared/utils/postCounts";

const TABLE = "comments";
const LIKES_TABLE = "comment_likes";

const supabaseTyped = supabase as unknown as AdminSupabaseClient;

interface CommentProfileRow {
  id: string;
  name: string | null;
  avatar_url: string | null;
  verified?: boolean | null;
}

interface CommentLikeRow {
  liker_profile_id: string;
}

interface CommentReadRow {
  id: string;
  post_id: string;
  author_profile_id: string;
  content: string;
  parent_id: string | null;
  likes_count: number | null;
  created_at: string;
  updated_at: string;
  profile?: CommentProfileRow | CommentProfileRow[] | null;
  viewer_likes?: CommentLikeRow[] | null;
}

function firstProfile(
  value: CommentReadRow["profile"],
): CommentProfileRow | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function toComment(
  row: CommentReadRow,
  viewerProfileId: string | null,
): CommentWithReplies {
  const profile = firstProfile(row.profile);
  return {
    id: row.id,
    post_id: row.post_id,
    author_profile_id: row.author_profile_id,
    content: row.content,
    parent_id: row.parent_id,
    likes_count: sanitizePostCount(row.likes_count),
    // is_liked é do viewer: curtida de qualquer outra pessoa não acende o
    // estado, e sem perfil resolvido é fail-closed (nunca inventa curtida).
    is_liked:
      viewerProfileId !== null &&
      Boolean(
        row.viewer_likes?.some(
          (like) => like.liker_profile_id === viewerProfileId,
        ),
      ),
    created_at: row.created_at,
    updated_at: row.updated_at,
    profile: profile
      ? createProfileSummary({
          id: profile.id,
          displayName: profile.name?.trim() || "Usuario",
          avatarUrl: profile.avatar_url,
          verified: Boolean(profile.verified),
        })
      : undefined,
    replies: [],
  };
}

interface CommentTreeNode {
  id: string;
  parent_id?: string | null;
  created_at: string;
  replies: CommentTreeNode[];
}

function assembleCommentTree<T extends CommentTreeNode>(flat: T[]): T[] {
  const commentsById = new Map<string, T>();
  flat.forEach((comment) =>
    commentsById.set(comment.id, { ...comment, replies: [] }),
  );

  const roots: T[] = [];
  flat.forEach((row) => {
    const comment = commentsById.get(row.id);
    if (!comment) return;

    const parent = row.parent_id ? commentsById.get(row.parent_id) : null;
    if (parent && parent.id !== comment.id) parent.replies.push(comment);
    else roots.push(comment);
  });

  const oldestFirst = (left: CommentTreeNode, right: CommentTreeNode) =>
    left.created_at.localeCompare(right.created_at);
  const sortReplies = (items: CommentTreeNode[]) => {
    items.sort(oldestFirst);
    items.forEach((item) => sortReplies(item.replies));
  };
  roots.forEach((root) => sortReplies(root.replies));

  return roots.sort((left, right) =>
    right.created_at.localeCompare(left.created_at),
  );
}

function boundedInteger(value: number, minimum: number, maximum: number): number {
  if (!Number.isFinite(value)) return minimum;
  return Math.min(Math.max(Math.trunc(value), minimum), maximum);
}

function flattenComments<T extends CommentTreeNode>(
  comments: T[],
  into: T[] = [],
): T[] {
  comments.forEach((comment) => {
    into.push(comment);
    flattenComments(comment.replies as T[], into);
  });
  return into;
}

/**
 * Une a página seguinte à árvore já carregada: deduplica por id (a página
 * nova vence) e remonta a árvore, para respostas cujo pai veio numa página
 * anterior voltarem ao lugar certo em vez de virarem raízes soltas.
 */
export function mergeCommentPages<T extends CommentTreeNode>(
  current: T[],
  incoming: T[],
): T[] {
  const byId = new Map<string, T>();
  flattenComments(current).forEach((comment) => byId.set(comment.id, comment));
  flattenComments(incoming).forEach((comment) => byId.set(comment.id, comment));
  return assembleCommentTree([...byId.values()]);
}

// Cursor (created_at, id): created_at sozinho empata e pularia comentários
// criados no mesmo instante; o id desempata na mesma ordem da consulta.
const CURSOR_SEPARATOR = "|";
const CURSOR_ID_PATTERN = /^[A-Za-z0-9-]+$/;

function encodeCursor(row: CommentReadRow): string {
  return `${row.created_at}${CURSOR_SEPARATOR}${row.id}`;
}

function decodeCursor(
  cursor: string,
): { createdAt: string; id: string } | null {
  const [createdAt, id, ...rest] = cursor.split(CURSOR_SEPARATOR);
  if (rest.length > 0 || !createdAt || !id) return null;
  if (!CURSOR_ID_PATTERN.test(id)) return null;
  if (Number.isNaN(Date.parse(createdAt))) return null;
  return { createdAt, id };
}

/**
 * Busca uma página de comentários de um post (mais antigos primeiro, para a
 * árvore montar pai antes da resposta). Sem cursor é a primeira página;
 * `nextCursor` diferente de `null` significa que há mais — nada é truncado
 * em silêncio. Erro de leitura propaga: vazio é só post sem comentários.
 */
export async function getCommentsByPost(
  postId: string,
  params: CommentsPageParams = {},
): Promise<CommentsPage> {
  const limit = boundedInteger(params.limit ?? 50, 1, 100);
  const cursor = params.cursor ? decodeCursor(params.cursor) : null;
  if (params.cursor && !cursor) {
    throw new Error("Cursor de comentários inválido");
  }

  try {
    // Viewer para o is_liked: falha ao resolver o perfil não derruba a
    // leitura dos comentários — só deixa a curtida fail-closed.
    let viewerProfileId: string | null = null;
    try {
      viewerProfileId = (await profileService.getActiveProfile())?.id ?? null;
    } catch (profileError) {
      trackError(profileError as Error, {
        component: "comments.queries",
        action: "getCommentsByPost.viewerProfile",
        metadata: { postId },
      });
    }

    let query = supabaseTyped
      .from(TABLE)
      .select(
        `
          id,
          post_id,
          author_profile_id,
          content,
          parent_id,
          likes_count,
          created_at,
          updated_at,
          profile:profiles!comments_author_profile_id_fkey(id,name,avatar_url,verified),
          viewer_likes:comment_likes!comment_likes_comment_id_fkey(liker_profile_id)
        `,
      )
      .eq("post_id", postId)
      .eq("is_removed", false)
      .eq("is_hidden", false);

    if (cursor) {
      query = query.or(
        `created_at.gt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.gt.${cursor.id})`,
      );
    }

    // limit + 1: a linha extra só prova que existe página seguinte.
    const { data, error } = await query
      // Filtra o embed: sem isto o PostgREST devolve TODAS as curtidoras de
      // cada comentário. Sem viewer, uuid nulo não casa com ninguém.
      .eq(
        "viewer_likes.liker_profile_id",
        viewerProfileId ?? NIL_UUID,
      )
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(limit + 1);

    if (error) throw error;
    const rows = (data ?? []) as unknown as CommentReadRow[];
    const pageRows = rows.slice(0, limit);
    const lastRow = pageRows[pageRows.length - 1];
    return {
      comments: assembleCommentTree(
        pageRows.map((row) => toComment(row, viewerProfileId)),
      ),
      nextCursor:
        rows.length > limit && lastRow ? encodeCursor(lastRow) : null,
    };
  } catch (error) {
    trackError(error as Error, {
      component: "comments.queries",
      action: "getCommentsByPost",
      metadata: { postId, limit, hasCursor: Boolean(cursor) },
    });
    throw error;
  }
}

/**
 * Busca um comentário por ID
 */
export async function getCommentById(commentId: string): Promise<Comment | null> {
  try {
    const { data, error } = await supabaseTyped
      .from(TABLE)
      .select("*")
      .eq("id", commentId)
      .single();

    if (error) {
      // PGRST116 = nenhuma linha: ausência real, não falha.
      if (error.code === "PGRST116") return null;
      throw error;
    }
    return data;
  } catch (error) {
    trackError(error as Error, {
      component: "comments.queries",
      action: "getCommentById",
      metadata: { commentId },
    });
    throw error;
  }
}

/**
 * Conta comentários de um post
 */
export async function getCommentsCount(postId: string): Promise<number> {
  try {
    const { count, error } = await supabaseTyped
      .from(TABLE)
      .select("*", { count: "exact", head: true })
      .eq("post_id", postId)
      .eq("is_removed", false)
      .eq("is_hidden", false);

    if (error) throw error;
    return count || 0;
  } catch (error) {
    trackError(error as Error, {
      component: "comments.queries",
      action: "getCommentsCount",
      metadata: { postId },
    });
    throw error;
  }
}

/**
 * Conta comentários de um autor
 */
export async function getCommentCountByAuthor(authorProfileId: string): Promise<number> {
  try {
    const { count, error } = await supabaseTyped
      .from(TABLE)
      .select("*", { count: "exact", head: true })
      .eq("author_profile_id", authorProfileId);

    if (error) throw error;
    return count || 0;
  } catch (error) {
    trackError(error as Error, {
      component: "comments.queries",
      action: "getCommentCountByAuthor",
      metadata: { authorProfileId },
    });
    throw error;
  }
}

/**
 * Busca comentários de um autor
 */
export async function getCommentsByAuthor(
  authorProfileId: string,
  options?: { limit?: number; offset?: number },
): Promise<Comment[]> {
  try {
    const limit = boundedInteger(options?.limit ?? 20, 1, 100);
    const requestedOffset = options?.offset ?? 0;
    if (Number.isFinite(requestedOffset) && requestedOffset > 10_000) return [];
    const offset = boundedInteger(requestedOffset, 0, 10_000);

    const query = supabaseTyped
      .from(TABLE)
      .select(
        "id, post_id, content, author_profile_id, created_at, updated_at, likes_count",
      )
      .eq("author_profile_id", authorProfileId)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    const { data, error } = await query;

    if (error) throw error;
    return data || [];
  } catch (error) {
    trackError(error as Error, {
      component: "comments.queries",
      action: "getCommentsByAuthor",
      metadata: { authorProfileId, options },
    });
    throw error;
  }
}

// ============================================================================
// 📊 ESTATÍSTICAS ADMINISTRATIVAS
// ============================================================================

/**
 * 📊 OBTER CONTAGEM TOTAL DE COMENTÁRIOS
 * ✅ SSOT para contagem de comentários no dashboard admin
 */
export async function getTotalCommentsCount(): Promise<number> {
  try {
    const { count, error } = await supabaseTyped
      .from(TABLE)
      .select("*", { count: "exact", head: true });

    if (error) {
      trackError(error, {
        component: "comments.queries",
        action: "getTotalCommentsCount",
      });
      return 0;
    }

    return count || 0;
  } catch (error) {
    trackError(error as Error, {
      component: "comments.queries",
      action: "getTotalCommentsCount",
    });
    return 0;
  }
}

/**
 * 📋 OBTER COMENTÁRIOS RECENTES
 * ✅ SSOT para atividade recente de comentários
 */
export async function getRecentComments(limit = 10): Promise<any[]> {
  try {
    const boundedLimit = boundedInteger(limit, 1, 50);
    const { data, error } = await supabaseTyped
      .from(TABLE)
      .select("id, content, author_profile_id, post_id, created_at")
      .order("created_at", { ascending: false })
      .limit(boundedLimit);

    if (error) {
      trackError(error, {
        component: "comments.queries",
        action: "getRecentComments",
        metadata: { limit },
      });
      return [];
    }

    return data || [];
  } catch (error) {
    trackError(error as Error, {
      component: "comments.queries",
      action: "getRecentComments",
    });
    return [];
  }
}

/**
 * 📅 OBTER COMENTÁRIOS CRIADOS EM UM PERÍODO
 * ✅ SSOT para atividade de comentários por período
 */
export async function getCommentsCreatedInPeriod(
  startDate: Date,
  endDate: Date,
): Promise<number> {
  try {
    const { count, error } = await supabaseTyped
      .from(TABLE)
      .select("*", { count: "exact", head: true })
      .gte("created_at", startDate.toISOString())
      .lte("created_at", endDate.toISOString());

    if (error) {
      trackError(error, {
        component: "comments.queries",
        action: "getCommentsCreatedInPeriod",
        metadata: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
      });
      return 0;
    }

    return count || 0;
  } catch (error) {
    trackError(error as Error, {
      component: "comments.queries",
      action: "getCommentsCreatedInPeriod",
    });
    return 0;
  }
}
