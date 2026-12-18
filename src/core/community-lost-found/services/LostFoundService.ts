import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { COMMUNITY_RUNTIME_LIMITS } from "@/shared/constants/communityRuntime";
import type { TerritoryFilter } from "@/core/location";
import { mediaService } from "@/core/media/services/MediaService";
import {
  assertValidLostFoundCategory,
  assertValidLostFoundCommentContent,
  assertValidLostFoundDescription,
  assertValidLostFoundPostId,
  assertValidLostFoundTitle,
  assertValidLostFoundTipo,
  sanitizeLostFoundDate,
  sanitizeLostFoundImages,
  sanitizeLostFoundLocal,
  sanitizeLostFoundLocationId,
} from "@/core/community-lost-found/lostFoundWriteGate";
import { isValidUUID } from "@/shared/utils/validation";
import { buildSafeOrILikeFilter } from "@/shared/utils/sqlSanitization";

type QueryResult<T> = Promise<{
  data: T;
  error: { code?: string; message?: string } | null;
}>;

interface QueryBuilder<TRow> {
  select(columns?: string): QueryBuilder<TRow>;
  insert(values: unknown): QueryBuilder<TRow>;
  update(values: unknown): QueryBuilder<TRow>;
  delete(): QueryBuilder<TRow>;
  eq(column: string, value: unknown): QueryBuilder<TRow>;
  in(column: string, values: readonly unknown[]): QueryBuilder<TRow>;
  or(filters: string): QueryBuilder<TRow>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<TRow>;
  limit(value: number): QueryBuilder<TRow>;
  maybeSingle(): QueryResult<TRow | null>;
  single(): QueryResult<TRow>;
  then<
    TResult1 = {
      data: TRow[];
      error: { code?: string; message?: string } | null;
    },
    TResult2 = never,
  >(
    onfulfilled?:
      | ((value: {
          data: TRow[];
          error: { code?: string; message?: string } | null;
        }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2>;
}

interface LostFoundDbClient {
  from<TRow>(table: string): QueryBuilder<TRow>;
}

const lostFoundDb = supabase as unknown as LostFoundDbClient;

export interface LostFoundPost {
  id: string;
  autor_id: string;
  tipo: "perdido" | "achado";
  titulo: string;
  descricao: string;
  categoria: string;
  local_perdido?: string;
  data_perdido?: string;
  imagens?: string[];
  location_id?: string | null;
  resolvido: boolean;
  created_at: string;
  updated_at: string;
}

export interface LostFoundPageCursor {
  createdAt: string;
  id: string;
}

export interface LostFoundPage {
  items: LostFoundPost[];
  nextCursor: LostFoundPageCursor | null;
}

export interface LostFoundComment {
  id: string;
  post_id: string;
  autor_id: string;
  conteudo: string;
  texto?: string;
  created_at: string;
}

export interface LostFoundCommentsPage {
  items: LostFoundComment[];
  /** true quando há comentários além do teto de leitura (não exibidos). */
  truncated: boolean;
}

export type CreateLostFoundPostInput = Omit<
  LostFoundPost,
  "id" | "autor_id" | "resolvido" | "created_at" | "updated_at"
>;

const LOST_FOUND_POST_SELECT = [
  "id",
  "autor_id",
  "tipo",
  "titulo",
  "descricao",
  "categoria",
  "local_perdido",
  "data_perdido",
  "imagens",
  "location_id",
  "resolvido",
  "created_at",
  "updated_at",
].join(",");

const LOST_FOUND_COMMENT_SELECT = "id,post_id,autor_id,conteudo,created_at";

const DEFAULT_PAGE_SIZE = COMMUNITY_RUNTIME_LIMITS.LOST_FOUND_DEFAULT_PAGE_SIZE;

function normalizeCursor(
  cursor: LostFoundPageCursor | null,
): LostFoundPageCursor | null {
  if (!cursor) return null;
  if (!isValidUUID(cursor.id))
    throw new Error("invalid_lost_found_cursor");

  const timestamp = new Date(cursor.createdAt);
  if (Number.isNaN(timestamp.getTime())) {
    throw new Error("invalid_lost_found_cursor");
  }

  return { createdAt: timestamp.toISOString(), id: cursor.id };
}

class LostFoundServiceClass {
  async getPostById(id: string): Promise<LostFoundPost | null> {
    try {
      const { data, error } = await lostFoundDb
        .from<LostFoundPost>("lost_found_posts")
        .select(LOST_FOUND_POST_SELECT)
        .eq("id", id)
        .maybeSingle();

      if (error) throw error;
      // null só quando a leitura deu certo e não há linha (404 honesto);
      // erro de leitura propaga, como em getPostsPage (onda 303B).
      return data;
    } catch (error) {
      // Erro ≠ não-encontrado: null só para ausência legítima (maybeSingle
      // sem linha). Engolir o erro fazia o detalhe afirmar "Publicação não
      // encontrada" em falha de leitura (onda 286B).
      logger.error("LostFoundService.getPostById", error);
      throw error;
    }
  }

  async createPost(
    postData: CreateLostFoundPostInput,
  ): Promise<LostFoundPost> {
    try {
      // Portão de escrita (onda 22): tipo, título, descrição, categoria,
      // local, data, imagens e território julgados pelos puros de
      // lostFoundWriteGate antes de qualquer ida ao banco.
      const judgedPost: CreateLostFoundPostInput = {
        ...postData,
        tipo: assertValidLostFoundTipo(postData.tipo),
        titulo: assertValidLostFoundTitle(postData.titulo),
        descricao: assertValidLostFoundDescription(postData.descricao),
        categoria: assertValidLostFoundCategory(postData.categoria),
        local_perdido: sanitizeLostFoundLocal(postData.local_perdido),
        data_perdido: sanitizeLostFoundDate(postData.data_perdido),
        imagens: sanitizeLostFoundImages(postData.imagens),
        location_id: sanitizeLostFoundLocationId(postData.location_id),
      };
      const { data, error } = await lostFoundDb
        .from<LostFoundPost>("lost_found_posts")
        .insert([judgedPost])
        .select(LOST_FOUND_POST_SELECT)
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      // Escrita que falhou não vira null: quem chama afirmava sucesso
      // (ou genérico) sem prova de persistência. Propaga (onda 305B).
      logger.error("LostFoundService.createPost", error);
      throw error;
    }
  }

  async createPostWithImage(
    postData: Omit<CreateLostFoundPostInput, "imagens">,
    ownerProfileId: string,
    imageFile: File | null,
  ): Promise<LostFoundPost> {
    if (!imageFile) return this.createPost({ ...postData, imagens: [] });

    try {
      const asset = await mediaService.uploadMediaAsset(
        ownerProfileId,
        imageFile,
        "post_image",
      );
      return await this.createPost({
        ...postData,
        imagens: [asset.reference],
      });
    } catch (error) {
      logger.error("LostFoundService.createPostWithImage", error);
      throw error;
    }
  }

  async toggleResolved(postId: string): Promise<boolean> {
    try {
      const current = await this.getPostById(postId);
      if (!current) return false;
      // Sem .select(), RLS filtrando a linha devolve error=null e 0 linhas:
      // sucesso falso. Confirmar a linha afetada (padrao onda 12).
      const { data, error } = await lostFoundDb
        .from<LostFoundPost>("lost_found_posts")
        .update({ resolvido: !current.resolvido })
        .eq("id", postId)
        .select("id");
      if (error) throw error;
      if (!data?.length) return false;
      return true;
    } catch (error) {
      // false = publicação ausente ou 0 linhas (RLS); erro de leitura/
      // escrita propaga — a página afirmava "Marcado como resolvido!"
      // em qualquer desfecho (onda 305B).
      logger.error("LostFoundService.toggleResolved", error);
      throw error;
    }
  }

  async getComments(postId: string): Promise<LostFoundCommentsPage> {
    try {
      const max = COMMUNITY_RUNTIME_LIMITS.LOST_FOUND_COMMENTS_MAX;
      const { data, error } = await lostFoundDb
        .from<LostFoundComment>("lost_found_comments")
        .select(LOST_FOUND_COMMENT_SELECT)
        .eq("post_id", postId)
        .order("created_at", { ascending: true })
        // Teto+1: truncamento sinalizado, nunca silencioso (onda 286B).
        .limit(max + 1);

      if (error) throw error;
      const rows = data ?? [];
      return {
        items: rows.slice(0, max),
        truncated: rows.length > max,
      };
    } catch (error) {
      // Erro ≠ vazio: devolver [] fazia o detalhe afirmar "Nenhum
      // comentário ainda" com contador 0 em falha de leitura.
      logger.error("LostFoundService.getComments", error);
      throw error;
    }
  }

  async createComment(
    commentData: Pick<LostFoundComment, "post_id" | "conteudo">,
  ): Promise<LostFoundComment> {
    try {
      // Portão de escrita (onda 22): post_id e texto julgados antes do
      // insert — comentário vazio/gigante não grava.
      const judgedComment = {
        post_id: assertValidLostFoundPostId(commentData.post_id),
        conteudo: assertValidLostFoundCommentContent(commentData.conteudo),
      };
      const { data, error } = await lostFoundDb
        .from<LostFoundComment>("lost_found_comments")
        .insert([judgedComment])
        .select(LOST_FOUND_COMMENT_SELECT)
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      // O detalhe limpava o texto e afirmava "Comentário enviado!"
      // com o insert falhado; o catch dele era morto (onda 305B).
      logger.error("LostFoundService.createComment", error);
      throw error;
    }
  }

  async getPostsPage(
    filters: {
      tipo?: LostFoundPost["tipo"] | "todos";
      categoria?: string;
      search?: string;
      territoryFilter?: TerritoryFilter;
    } = {},
    cursor: LostFoundPageCursor | null = null,
    limit = DEFAULT_PAGE_SIZE,
  ): Promise<LostFoundPage> {
    try {
      const boundedLimit = Math.min(
        Math.max(limit, 1),
        COMMUNITY_RUNTIME_LIMITS.LOST_FOUND_PAGE_SIZE_MAX,
      );
      const normalizedCursor = normalizeCursor(cursor);
      // Busca na consulta (onda 308B): filtrar só a página carregada no
      // cliente escondia item publicado além dela. Mesmo filtro seguro
      // do Q&A; termo só de curingas não vira "sem filtro" (devolveria
      // tudo como se correspondesse) — é página vazia honesta.
      const searchFilter = buildSafeOrILikeFilter(
        ["titulo", "descricao", "local_perdido"],
        filters.search,
      );
      if (filters.search?.trim() && !searchFilter) {
        return { items: [], nextCursor: null };
      }
      let query = lostFoundDb
        .from<LostFoundPost>("lost_found_posts")
        .select(LOST_FOUND_POST_SELECT)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(boundedLimit + 1);

      if (normalizedCursor) {
        query = query.or(
          `created_at.lt.${normalizedCursor.createdAt},and(created_at.eq.${normalizedCursor.createdAt},id.lt.${normalizedCursor.id})`,
        );
      }

      if (searchFilter) query = query.or(searchFilter);
      if (filters.tipo && filters.tipo !== "todos")
        query = query.eq("tipo", filters.tipo);
      if (filters.categoria && filters.categoria !== "todos")
        query = query.eq("categoria", filters.categoria);
      if (filters.territoryFilter?.scope === "location") {
        query = query.eq("location_id", filters.territoryFilter.location_id);
      } else if (
        filters.territoryFilter?.scope === "group" &&
        filters.territoryFilter.location_ids.length > 0
      ) {
        query = query.in("location_id", filters.territoryFilter.location_ids);
      }

      const { data, error } = await query;
      if (error) throw error;
      const rows = data ?? [];
      const items = rows.slice(0, boundedLimit);
      const lastItem = items.at(-1);

      return {
        items,
        nextCursor:
          rows.length > boundedLimit && lastItem
            ? { createdAt: lastItem.created_at, id: lastItem.id }
            : null,
      };
    } catch (error) {
      logger.error("LostFoundService.getPostsPage", error);
      throw error;
    }
  }
}

export const lostFoundService = new LostFoundServiceClass();
export { lostFoundService as LostFoundService };
