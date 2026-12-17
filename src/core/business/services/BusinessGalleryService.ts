import { mediaService } from "@/core/media/services/MediaService";
import { MEDIA_PRESET_CLIENT_CONFIG } from "@/core/media/config/mediaPresets";
import { BUSINESS_GALLERY_CONFIG } from "@/core/business/config/businessGalleryConfig";
import { supabase } from "@/integrations/supabase";
import {
  listBusinessGalleryPhotos,
  type BusinessGalleryPhoto,
} from "./businessGallery.read";

export type { BusinessGalleryPhoto };

// Leitura delega a fonte tipada unica (businessGallery.read); este servico
// fica com as escritas de gestao (upload/remover/destaque/reordenar).
const list = listBusinessGalleryPhotos;

async function upload(
  ownerProfileId: string,
  businessDataId: string,
  files: File[],
  currentCount: number,
): Promise<void> {
  if (currentCount + files.length > BUSINESS_GALLERY_CONFIG.maxPhotos) {
    throw new Error(`A galeria aceita no máximo ${BUSINESS_GALLERY_CONFIG.maxPhotos} fotos.`);
  }
  if (files.some((file) => file.size > MEDIA_PRESET_CLIENT_CONFIG.business_gallery.maxSourceBytes)) {
    throw new Error("Cada foto deve ter no máximo 5 MB.");
  }
  const existing = await list(businessDataId);
  if (existing.length + files.length > BUSINESS_GALLERY_CONFIG.maxPhotos) {
    throw new Error(`A galeria aceita no máximo ${BUSINESS_GALLERY_CONFIG.maxPhotos} fotos.`);
  }
  const nextOrder = existing.reduce((order, photo) => Math.max(order, photo.display_order + 1), 0);

  if (files.length === 0) return;
  // Contrato broker (onda 16), parte que cabe sem backend: assets primeiro,
  // depois UM insert com todas as linhas — statement unico e atomico, sem
  // galeria parcial se a insercao falhar (asset orfao segue p/ limpeza do
  // owner de midia, como antes). Falha de upload nao grava linha alguma.
  const rows = [];
  for (const [index, file] of files.entries()) {
    const asset = await mediaService.uploadMediaAsset(ownerProfileId, file, "business_gallery");
    rows.push({
      business_id: businessDataId,
      image_url: asset.reference,
      display_order: nextOrder + index,
      is_featured: existing.length === 0 && index === 0,
    });
  }
  const { data: inserted, error } = await supabase
    .from("business_gallery")
    .insert(rows)
    .select("id");
  if (error) throw error;
  if (!Array.isArray(inserted) || inserted.length !== rows.length) {
    throw new Error("Nao foi possivel adicionar as fotos a galeria.");
  }
}

async function remove(businessDataId: string, photoId: string): Promise<void> {
  const { data: removedPhoto, error: readError } = await supabase
    .from("business_gallery")
    .select("is_featured")
    .eq("business_id", businessDataId)
    .eq("id", photoId)
    .maybeSingle();
  if (readError) throw readError;
  // Sem .select(), RLS filtrando a linha devolve error=null e a foto fica — sucesso falso.
  const { data: deleted, error } = await supabase
    .from("business_gallery")
    .delete()
    .eq("business_id", businessDataId)
    .eq("id", photoId)
    .select("id");
  if (error) throw error;
  if (!Array.isArray(deleted) || deleted.length === 0) {
    throw new Error("Foto nao encontrada ou sem permissao para excluir.");
  }

  if (removedPhoto?.is_featured) {
    const { data: nextPhoto, error: nextError } = await supabase
      .from("business_gallery")
      .select("id")
      .eq("business_id", businessDataId)
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (nextError) {
      throw new Error(
        "Foto removida, mas não foi possível definir a nova foto de capa. Recarregue a galeria.",
      );
    }
    if (nextPhoto?.id) {
      try {
        await setFeatured(businessDataId, nextPhoto.id);
      } catch {
        // A foto ja saiu: reportar "nao removida" faria o dono tentar de
        // novo e receber "nao encontrada". Sucesso parcial dito como tal.
        throw new Error(
          "Foto removida, mas não foi possível definir a nova foto de capa. Recarregue a galeria.",
        );
      }
    }
  }
}

async function setFeatured(businessDataId: string, photoId: string): Promise<void> {
  // Sem transacao no browser (broker pos-#660): ler a capa atual antes
  // para poder compensar se desmarcar as outras falhar — sem isto a
  // galeria fica com duas capas e a vitrine escolhe pela ordem antiga.
  const { data: priorFeatured, error: priorError } = await supabase
    .from("business_gallery")
    .select("id")
    .eq("business_id", businessDataId)
    .eq("is_featured", true);
  if (priorError) throw priorError;
  const priorIds = (priorFeatured ?? []).map((photo) => photo.id);

  const { data: featured, error: featureError } = await supabase
    .from("business_gallery")
    .update({ is_featured: true })
    .eq("business_id", businessDataId)
    .eq("id", photoId)
    .select("id");
  if (featureError) throw featureError;
  if (!Array.isArray(featured) || featured.length === 0) {
    throw new Error("Foto nao encontrada ou sem permissao para destacar.");
  }
  // Desmarcar as outras: 0 linhas e legitimo (foto unica), nao confirma.

  const { error } = await supabase
    .from("business_gallery")
    .update({ is_featured: false })
    .eq("business_id", businessDataId)
    .neq("id", photoId);
  if (error) {
    // Compensacao best-effort: restaurar o conjunto de capas anterior.
    // Se a compensacao tambem falhar, o erro original segue sendo o
    // reportado e o refresh da tela mostra o estado real.
    try {
      if (!priorIds.includes(photoId)) {
        await supabase
          .from("business_gallery")
          .update({ is_featured: false })
          .eq("business_id", businessDataId)
          .eq("id", photoId);
      }
      for (const priorId of priorIds) {
        if (priorId === photoId) continue;
        await supabase
          .from("business_gallery")
          .update({ is_featured: true })
          .eq("business_id", businessDataId)
          .eq("id", priorId);
      }
    } catch {
      // best-effort: nao mascarar o erro original
    }
    throw error;
  }
}

async function reorder(businessDataId: string, orderedIds: string[]): Promise<void> {
  // Contrato broker (onda 16): orderedIds tem de ser permutacao exata das
  // fotos atuais. Sem transacao no browser, pre-validar antes de qualquer
  // UPDATE evita a ordem furada parcial do allSettled; divergencia = a
  // galeria mudou em outra aba, recarregar em vez de gravar por cima.
  const current = await list(businessDataId);
  const currentIds = new Set(current.map((photo) => photo.id));
  if (
    orderedIds.length !== current.length ||
    new Set(orderedIds).size !== orderedIds.length ||
    orderedIds.some((photoId) => !currentIds.has(photoId))
  ) {
    throw new Error(
      "A galeria mudou; recarregue as fotos antes de reordenar.",
    );
  }
  let applied = 0;
  for (const [displayOrder, photoId] of orderedIds.entries()) {
    const { data, error } = await supabase
      .from("business_gallery")
      .update({ display_order: displayOrder })
      .eq("business_id", businessDataId)
      .eq("id", photoId)
      .select("id");
    if (error || !Array.isArray(data) || data.length === 0) {
      // Sem transacao: parte da ordem pode ja ter sido gravada. Dizer
      // "parcialmente" evita o dono assumir que nada mudou; a proxima
      // reordenacao continua valida (permutacao exata do estado atual).
      if (applied > 0) {
        throw new Error(
          "A ordem foi aplicada parcialmente; recarregue as fotos e tente de novo.",
        );
      }
      if (error) throw error;
      throw new Error("Foto nao encontrada ou sem permissao para reordenar.");
    }
    applied += 1;
  }
}

export const businessGalleryService = {
  list,
  upload,
  remove,
  setFeatured,
  reorder,
  maxPhotos: BUSINESS_GALLERY_CONFIG.maxPhotos,
};
