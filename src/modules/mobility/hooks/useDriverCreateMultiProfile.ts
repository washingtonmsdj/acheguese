import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MobilityRpcService } from "@/core/mobility/services/MobilityRpcService";
import {
  DriverDocumentService,
  type DriverDocumentFiles,
} from "@/core/mobility/services/DriverDocumentService";
import { MOBILITY_QUERY_KEYS } from "@/core/mobility/constants";
import {
  buildDriverProfileCreatePayload,
  type DriverRegistrationInput,
} from "@/core/mobility/utils/driverRegistration";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

type CreateDriverInput = DriverRegistrationInput;

interface UseDriverCreateOptions {
  onSuccess?: (result: { profile_id: string; handle: string }) => void;
  onError?: (error: Error) => void;
}

interface CreateDriverVariables {
  input: CreateDriverInput;
  documents: DriverDocumentFiles;
}

interface UseDriverCreateReturn {
  // Documentos obrigatórios: cadastro sem CNH/CRLV não pode virar
  // sucesso sem verificação (a página já descartou o argumento uma vez).
  createDriver: (data: CreateDriverInput, documents: DriverDocumentFiles) => void;
  createDriverAsync: (
    data: CreateDriverInput,
    documents: DriverDocumentFiles,
  ) => Promise<{ profile_id: string; handle: string }>;
  isLoading: boolean;
  isSuccess: boolean;
  isError: boolean;
  error: Error | null;
  data: { profile_id: string; handle: string } | undefined;
  reset: () => void;
}

export function useDriverCreateMultiProfile(
  options: UseDriverCreateOptions = {},
): UseDriverCreateReturn {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (
      variables: CreateDriverVariables,
    ): Promise<{ profile_id: string; handle: string }> => {
      const input = variables.input;
      if (!variables.documents?.cnhFile || !variables.documents?.crlvFile) {
        throw new Error("Envie as fotos da CNH e do CRLV para concluir o cadastro");
      }
      const payload = await buildDriverProfileCreatePayload(input);

      const result = await MobilityRpcService.createDriverProfile({
        handle: payload.handle,
        displayName: payload.displayName,
        avatarUrl: payload.avatarUrl,
        bio: payload.bio,
        extensionData: payload.extensionData,
      });

      if (!result.success || !result.data) {
        throw new Error(result.error || "Falha ao criar perfil de motorista");
      }

      const handle = result.data.handle?.trim();
      if (!handle) {
        throw new Error("Resposta inválida ao criar perfil de motorista");
      }

      // Documentos vao na mesma mutacao: o cadastro so e dado como
      // concluido depois que as fotos da CNH/CRLV sobem pelo broker e a
      // solicitacao de verificacao e aberta. Se o envio falhar, o perfil
      // ja existe, mas o erro e declarado (nada de sucesso falso).
      try {
        await DriverDocumentService.submitDriverDocuments(
          result.data.profile_id,
          variables.documents,
        );
      } catch (error) {
        throw new Error(
          "Perfil criado, mas o envio dos documentos falhou. " +
            (error instanceof Error
              ? error.message
              : "Tente enviar as fotos novamente."),
        );
      }

      return {
        profile_id: result.data.profile_id,
        handle,
      };
    },

    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: MOBILITY_QUERY_KEYS.drivers() });
      queryClient.invalidateQueries({ queryKey: MOBILITY_QUERY_KEYS.profiles() });

      toast.success("Cadastro de motorista criado com sucesso", {
        description: "Aguarde a validação da sua documentação para começar a operar.",
      });
      options.onSuccess?.(result);
    },

    onError: (error: Error) => {
      toast.error(getFriendlyErrorMessage(error, "Erro ao criar perfil de motorista. Tente novamente."));
      options.onError?.(error);
    },
  });

  return {
    createDriver: (data, documents) => mutation.mutate({ input: data, documents }),
    createDriverAsync: (data, documents) =>
      mutation.mutateAsync({ input: data, documents }),
    isLoading: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    error: mutation.error,
    data: mutation.data,
    reset: mutation.reset,
  };
}