import { supabase, type Database } from "@/integrations/supabase";

/**
 * Leitura tipada unica da galeria (SSOT).
 *
 * `business_gallery.business_id` referencia `business_data.id` (FK gerada),
 * nao `profiles.id`. Quem recebe profile_id resolve a identidade antes
 * (ver getGallery em business.queries.ts) e chama esta fonte com o
 * business_data.id. Gestao (BusinessGalleryService) e leitura publica
 * consomem esta mesma query; nao duplicar select/ordenacao em outra camada.
 * Erro propaga: falha de consulta nao equivale a galeria vazia.
 */
export type BusinessGalleryPhoto =
  Database["public"]["Tables"]["business_gallery"]["Row"];

export async function listBusinessGalleryPhotos(
  businessDataId: string,
): Promise<BusinessGalleryPhoto[]> {
  if (!businessDataId?.trim()) {
    throw new Error("Não foi possível carregar as fotos da empresa.");
  }
  const { data, error } = await supabase
    .from("business_gallery")
    .select(
      "id,business_id,image_url,caption,display_order,is_featured,created_at,updated_at",
    )
    .eq("business_id", businessDataId)
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw error;
  // Payload nulo/não-lista sem erro é leitura desconhecida, não galeria
  // vazia (onda 327A): [] provado segue vazio.
  if (!Array.isArray(data)) {
    throw new Error("Não foi possível carregar as fotos da empresa.");
  }
  return data;
}

/**
 * Projecao publica das URLs: destaque primeiro, depois a ordem de exibicao
 * da gestao. Pura e testavel; a ordenacao de gestao (list) nao muda.
 */
export function toPublicGalleryImageUrls(
  photos: readonly BusinessGalleryPhoto[],
): string[] {
  return [...photos]
    .sort((a, b) => {
      if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1;
      if (a.display_order !== b.display_order) {
        return a.display_order - b.display_order;
      }
      const byCreatedAt = a.created_at.localeCompare(b.created_at);
      return byCreatedAt !== 0 ? byCreatedAt : a.id.localeCompare(b.id);
    })
    .map((photo) => photo.image_url)
    .filter((url): url is string => Boolean(url));
}
