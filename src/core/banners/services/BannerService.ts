/**
 * BannerService - SSOT para banners
 *
 * Contrato = colunas reais da tabela `banners` (types.generated.ts):
 * id, title, image_url, link_url, position, priority, is_active,
 * starts_at, ends_at, created_at, updated_at.
 * Nao existem description/page/cores/contadores: campo fora do schema
 * quebra o insert (PostgREST) ou vira metrica fantasma na UI.
 *
 * Erro de leitura lanca (erro != vazio); quem chama decide a superficie.
 */

import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { extractErrorMessage } from "@/shared/utils/friendlyError";
import { mediaService } from "@/core/media/services/MediaService";

type QueryError = {
  message?: string | null;
  details?: string | null;
  hint?: string | null;
  code?: string | null;
};

type QueryArrayResult<T> = {
  data: T[] | null;
  error: QueryError | null;
};

type QuerySingleResult<T> = {
  data: T | null;
  error: QueryError | null;
};

type QueryBuilder<T extends object> = PromiseLike<QueryArrayResult<T>> & {
  select(columns?: string): QueryBuilder<T>;
  eq(column: string, value: unknown): QueryBuilder<T>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<T>;
  insert(values: Record<string, unknown> | Array<Record<string, unknown>>): QueryBuilder<T>;
  update(values: Record<string, unknown>): QueryBuilder<T>;
  delete(): QueryBuilder<T>;
  single(): Promise<QuerySingleResult<T>>;
};

type BannerDbClient = {
  from<T extends object>(table: string): QueryBuilder<T>;
};

const supabaseTyped = supabase as unknown as BannerDbClient;

export type BannerPosition = "top" | "middle" | "bottom" | "sidebar";

export interface Banner {
  id: string;
  title: string;
  image_url: string;
  link_url: string | null;
  position: BannerPosition | null;
  priority: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateBannerInput {
  title: string;
  image_url: string;
  link_url?: string | null;
  position: BannerPosition;
  priority?: number;
  is_active?: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
}

export class BannerService {
  /**
   * Banners ativos dentro da janela de exibicao, maior prioridade primeiro.
   * Erro lanca: superficie publica decide se degrada para vazio.
   */
  static async getActiveBanners(position?: BannerPosition): Promise<Banner[]> {
    let query = supabaseTyped
      .from<Banner>("banners")
      .select("*")
      .eq("is_active", true);

    if (position) {
      query = query.eq("position", position);
    }

    const { data, error } = await query;
    if (error) {
      logger.error("Error fetching active banners:", error);
      throw new Error(
        `Erro ao carregar banners: ${extractErrorMessage(error, "erro desconhecido")}`,
      );
    }

    const now = new Date();
    return (data ?? [])
      .filter((banner) => {
        const startsAt = banner.starts_at ? new Date(banner.starts_at) : null;
        const endsAt = banner.ends_at ? new Date(banner.ends_at) : null;
        return (!startsAt || startsAt <= now) && (!endsAt || endsAt >= now);
      })
      .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  }

  /** Todos os banners (admin). Erro lanca, nunca vira lista vazia. */
  static async getAllBanners(): Promise<Banner[]> {
    const { data, error } = await supabaseTyped
      .from<Banner>("banners")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      logger.error("Error fetching all banners:", error);
      throw new Error(
        `Erro ao carregar banners: ${extractErrorMessage(error, "erro desconhecido")}`,
      );
    }
    return data ?? [];
  }

  static async createBanner(input: CreateBannerInput): Promise<Banner> {
    const { data, error } = await supabaseTyped
      .from<Banner>("banners")
      .insert({
        ...input,
        is_active: input.is_active ?? true,
        priority: input.priority ?? 0,
      })
      .select()
      .single();

    if (error || !data) {
      logger.error("Error creating banner:", error);
      throw new Error(
        `Erro ao criar banner: ${extractErrorMessage(error, "erro desconhecido")}`,
      );
    }
    return data;
  }

  static async updateBanner(
    id: string,
    updates: Partial<CreateBannerInput>,
  ): Promise<Banner> {
    const { data, error } = await supabaseTyped
      .from<Banner>("banners")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error || !data) {
      logger.error("Error updating banner:", error);
      throw new Error(
        `Erro ao atualizar banner: ${extractErrorMessage(error, "erro desconhecido")}`,
      );
    }
    return data;
  }

  static async toggleBannerStatus(id: string, is_active: boolean): Promise<void> {
    const { data, error } = await supabaseTyped
      .from<Banner>("banners")
      .update({ is_active })
      .eq("id", id)
      .select("id");

    if (error) {
      logger.error("Error toggling banner status:", error);
      throw new Error(
        `Erro ao alterar status: ${extractErrorMessage(error, "erro desconhecido")}`,
      );
    }
    if (!data?.length) throw new Error("Banner não encontrado ou sem permissão.");
  }

  static async deleteBanner(id: string): Promise<void> {
    const { data, error } = await supabaseTyped
      .from<Banner>("banners")
      .delete()
      .eq("id", id)
      .select("id");

    if (error) {
      logger.error("Error deleting banner:", error);
      throw new Error(
        `Erro ao deletar banner: ${extractErrorMessage(error, "erro desconhecido")}`,
      );
    }
    if (!data?.length) throw new Error("Banner não encontrado ou sem permissão.");
  }

  /** Upload de imagem de banner (SSOT media preset site_banner). */
  static async uploadBannerImage(
    ownerProfileId: string,
    file: File,
  ): Promise<string> {
    try {
      const upload = await mediaService.uploadMediaAsset(
        ownerProfileId,
        file,
        "site_banner",
      );
      return upload.reference;
    } catch (error: unknown) {
      logger.error("Error uploading banner image:", error);
      throw new Error(
        `Erro ao fazer upload: ${extractErrorMessage(error, "erro desconhecido")}`,
      );
    }
  }
}
