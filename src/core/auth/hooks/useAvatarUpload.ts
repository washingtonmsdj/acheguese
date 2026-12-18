import { useState, useCallback } from "react";
import { profileService } from "@/core/profiles/services/ProfileService";
import { useToast } from "@/shared/hooks/use-toast";
import { trackError } from "@/shared/utils/errorTracking";
import { AUTH_AVATAR_UPLOAD_LIMITS } from "@/core/auth/constants/avatar";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

export function useAvatarUpload(onSuccess?: (avatarReference: string) => void) {
  const { toast } = useToast();
  const [uploading, setUploading] = useState(false);

  const uploadAvatar = useCallback(
    async (
      file: File,
      // Alvo explícito: a superfície que exibe o perfil decide onde a foto
      // grava. Inferir do perfil ativo da sessão sobrescrevia o avatar de
      // outro perfil (ex.: empresa) ao trocar a foto no hub da conta, que
      // exibe o perfil pessoal.
      profileId: string | null | undefined,
    ): Promise<boolean> => {
      if (!profileId) {
        toast({
          title: "Erro",
          description: "Não foi possível identificar o perfil da foto.",
          variant: "destructive",
        });
        return false;
      }

      if (file.size > AUTH_AVATAR_UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES) {
        toast({
          title: "Arquivo muito grande",
          description: "O tamanho máximo é 2MB",
          variant: "destructive",
        });
        return false;
      }

      setUploading(true);

      try {
        // Profile owns both the MediaAsset and the persisted avatar reference.
        const avatarReference = await profileService.uploadAvatar(
          profileId,
          file,
        );

        toast({ title: "Foto atualizada com sucesso!" });
        onSuccess?.(avatarReference);
        return true;
      } catch (err) {
        trackError(err as Error, {
          component: "useAvatarUpload",
          action: "uploadAvatar",
          metadata: {
            profileId,
            fileName: file.name,
            fileSize: file.size,
          },
        });
        toast({
          title: "Não foi possível enviar a foto",
          description: getFriendlyErrorMessage(err, "Erro ao enviar a foto. Tente novamente."),
          variant: "destructive",
        });
        return false;
      } finally {
        setUploading(false);
      }
    },
    [toast, onSuccess],
  );

  return {
    uploading,
    uploadAvatar,
  };
}
