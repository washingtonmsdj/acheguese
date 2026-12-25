/**
 * useCreatePostForm - Hook para gerenciar formulário de criação de post
 */

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { PostType } from "@/core/posts/types.ts";
import {
  MEDIA_IMAGE_SOURCE_MIME_TYPES,
  MEDIA_PRESET_CLIENT_CONFIG,
} from "@/core/media/config/mediaPresets";
import { POST_LIMITS } from "@/shared/constants/socialContent";

export function useCreatePostForm() {
  const [content, setContent] = useState("");
  const [type, setType] = useState<PostType>("discussao");
  const [reach, setReach] = useState<"street" | "neighborhood" | "city">(
    "neighborhood",
  );
  const [images, setImages] = useState<string[]>([]);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const imagesRef = useRef<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(
    () => () => {
      imagesRef.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );

  const characterCount = content.length;
  const isValid = characterCount >= 20 && characterCount <= 2000;

  const handleAddImage = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    // Limpar sempre: sem isso, selecionar o mesmo arquivo de novo (ex.:
    // depois de uma rejeição) não dispara change e o clique parece morto.
    e.target.value = "";
    if (selected.length === 0) return;

    // Mesma allowlist/teto que o upload impõe (MediaService, preset
    // post_image): rejeitar na seleção, com motivo, em vez de mostrar
    // preview de arquivo que só falha ao publicar — ou descartar em
    // silêncio o que passa do limite.
    const maxSourceBytes =
      MEDIA_PRESET_CLIENT_CONFIG.post_image.maxSourceBytes;
    const availableSlots = Math.max(
      0,
      POST_LIMITS.MAX_IMAGES - imageFiles.length,
    );
    const accepted: File[] = [];
    let rejectedFormat = 0;
    let rejectedSize = 0;
    let rejectedOverflow = 0;
    for (const file of selected) {
      if (
        !MEDIA_IMAGE_SOURCE_MIME_TYPES.some((type) => type === file.type)
      ) {
        rejectedFormat += 1;
      } else if (file.size > maxSourceBytes) {
        rejectedSize += 1;
      } else if (accepted.length >= availableSlots) {
        rejectedOverflow += 1;
      } else {
        accepted.push(file);
      }
    }

    const reasons: string[] = [];
    if (rejectedFormat > 0) {
      reasons.push(
        `${rejectedFormat} em formato não aceito (use JPG, PNG, WebP ou GIF)`,
      );
    }
    if (rejectedSize > 0) {
      const maxMegabytes = Math.round(maxSourceBytes / (1024 * 1024));
      reasons.push(
        `${rejectedSize} acima do tamanho máximo de ${maxMegabytes} MB por imagem`,
      );
    }
    if (rejectedOverflow > 0) {
      reasons.push(
        `${rejectedOverflow} além do limite de ${POST_LIMITS.MAX_IMAGES} imagens por publicação`,
      );
    }
    if (reasons.length > 0) {
      toast.error(`Imagem(ns) não adicionada(s): ${reasons.join("; ")}.`);
    }
    if (accepted.length === 0) return;

    const newImages = accepted.map((file) => URL.createObjectURL(file));
    setImageFiles((current) => [...current, ...accepted]);
    setImages((current) => [...current, ...newImages]);
  };

  const handleRemoveImage = (index: number) => {
    setImages((current) => {
      const removed = current[index];
      if (removed) URL.revokeObjectURL(removed);
      return current.filter((_, currentIndex) => currentIndex !== index);
    });
    setImageFiles((current) =>
      current.filter((_, currentIndex) => currentIndex !== index),
    );
  };

  const validateForm = () => {
    return isValid;
  };

  const getFormData = () => {
    return {
      content,
      type,
      reach,
      images,
    };
  };

  const resetForm = () => {
    setContent("");
    setType("discussao");
    setReach("neighborhood");
    imagesRef.current.forEach((url) => URL.revokeObjectURL(url));
    imagesRef.current = [];
    setImages([]);
    setImageFiles([]);
  };

  return {
    content,
    setContent,
    type,
    setType,
    reach,
    setReach,
    images,
    imageFiles,
    characterCount,
    isValid,
    fileInputRef,
    handleAddImage,
    handleFileSelect,
    handleRemoveImage,
    validateForm,
    getFormData,
    resetForm,
  };
}
