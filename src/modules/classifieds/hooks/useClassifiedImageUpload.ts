/**
 * 🪝 HOOK: Upload de Imagens de Classificados
 *
 * Hook React para gerenciar upload de imagens com estado e callbacks.
 */
import { logger } from '@/shared/utils/logger';
import { useState, useCallback } from "react";
import { useSessionContext } from "@/core/session";
import { ClassifiedImageService, UploadedImage, UploadProgress } from "@/core/classifieds/services/ClassifiedImageService";
import { toast } from "sonner";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
interface UploadState {
  uploading: boolean;
  progress: Record<string, UploadProgress>;
  uploadedImages: UploadedImage[];
  error: string | null;
}

export function useClassifiedImageUpload() {
  const { activeProfile } = useSessionContext();
  const [state, setState] = useState<UploadState>({
    uploading: false,
    progress: {},
    uploadedImages: [],
    error: null,
  });

  /**
   * Valida uma imagem antes do upload.
   */
  const validateImage = useCallback((file: File) => {
    return ClassifiedImageService.validateImage(file);
  }, []);

  /**
   * Faz upload de uma única imagem.
   */
  const uploadImage = useCallback(
    async (file: File): Promise<UploadedImage> => {
      if (!activeProfile) {
        const message = "Você precisa estar logado para fazer upload";
        toast.error(message);
        setState((prev) => ({ ...prev, error: message }));
        throw new Error(message);
      }

      // Validação
      const validation = validateImage(file);
      if (!validation.valid) {
        toast.error(validation.error);
        setState((prev) => ({ ...prev, error: validation.error || null }));
        throw new Error(validation.error || "Arquivo inválido");
      }

      setState((prev) => ({
        ...prev,
        uploading: true,
        error: null,
      }));

      try {
        const uploaded = await ClassifiedImageService.uploadClassifiedImage(
          file,
          activeProfile.id,
          (progress) => {
            setState((prev) => ({
              ...prev,
              progress: {
                ...prev.progress,
                [file.name]: progress,
              },
            }));
          }
        );

        setState((prev) => ({
          ...prev,
          uploading: false,
          uploadedImages: [...prev.uploadedImages, uploaded],
        }));

        toast.success("Imagem enviada com sucesso!");
        return uploaded;
      } catch (error) {
        const errorMessage =
          getFriendlyErrorMessage(error, "Erro ao fazer upload");
        
        setState((prev) => ({
          ...prev,
          uploading: false,
          error: errorMessage,
        }));

        toast.error(errorMessage);
        throw new Error(errorMessage);
      }
    },
    [activeProfile, validateImage]
  );

  /**
   * Faz upload de múltiplas imagens.
   *
   * Erro de upload LANÇA (onda 290B): antes retornava [] e o
   * NovoClassificadoPage criava o anúncio sem as fotos com toast de
   * sucesso — foto escolhida sumia em silêncio. [] só significa
   * "nenhuma foto pedida", nunca "upload falhou".
   */
  const uploadMultipleImages = useCallback(
    async (files: File[]): Promise<UploadedImage[]> => {
      if (!activeProfile) {
        const message = "Você precisa estar logado para fazer upload";
        toast.error(message);
        setState((prev) => ({ ...prev, error: message }));
        throw new Error(message);
      }

      // Validar todas as imagens primeiro
      const validations = files.map((file) => ({
        file,
        validation: validateImage(file),
      }));

      const invalidFiles = validations.filter((v) => !v.validation.valid);
      if (invalidFiles.length > 0) {
        const message = `${invalidFiles.length} arquivo(s) inválido(s): ${invalidFiles[0].validation.error}`;
        toast.error(message);
        setState((prev) => ({ ...prev, error: message }));
        throw new Error(message);
      }

      setState((prev) => ({
        ...prev,
        uploading: true,
        error: null,
      }));

      try {
        const uploaded = await ClassifiedImageService.uploadMultipleImages(
          files,
          activeProfile.id,
          (fileName, progress) => {
            setState((prev) => ({
              ...prev,
              progress: {
                ...prev.progress,
                [fileName]: progress,
              },
            }));
          }
        );

        setState((prev) => ({
          ...prev,
          uploading: false,
          uploadedImages: [...prev.uploadedImages, ...uploaded],
        }));

        toast.success(`${uploaded.length} imagem(ns) enviada(s) com sucesso!`);
        return uploaded;
      } catch (error) {
        const errorMessage =
          getFriendlyErrorMessage(error, "Erro ao fazer upload");

        setState((prev) => ({
          ...prev,
          uploading: false,
          error: errorMessage,
        }));

        toast.error(errorMessage);
        throw new Error(errorMessage);
      }
    },
    [activeProfile, validateImage]
  );

  // Sem deleteImage (onda 290B): a versão anterior só removia do
  // estado local e exibia "Imagem removida" sem apagar o asset no
  // storage — sucesso falso e sem nenhum chamador. Remoção real
  // exige API de delete no MediaService (servidor), não toast local.

  /**
   * Reseta o estado.
   */
  const reset = useCallback(() => {
    setState({
      uploading: false,
      progress: {},
      uploadedImages: [],
      error: null,
    });
  }, []);

  return {
    // Estado
    uploading: state.uploading,
    progress: state.progress,
    uploadedImages: state.uploadedImages,
    error: state.error,

    // Métodos
    validateImage,
    uploadImage,
    uploadMultipleImages,
    reset,
  };
}

