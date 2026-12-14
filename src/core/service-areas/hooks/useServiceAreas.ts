import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  serviceAreasService,
  type CreateServiceAreaData,
  type UpdateServiceAreaData,
} from "../services/ServiceAreasService";
import { toast } from "sonner";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import {
  isDevAuthBypassEnabled,
  DEV_BYPASS_DRIVER_PROFILE_ID,
  DEV_BYPASS_MOTOBOY_PROFILE_ID,
} from "@/core/session/dev/devAuthBypass";
import { buildDevServiceAreas } from "@/core/mobility/dev/devServiceAreaMocks";

export function useServiceAreas(profileId: string) {
  return useQuery({
    queryKey: ["service-areas", profileId],
    queryFn: () => {
      // DEV-ONLY bypass (onda-pc-1, frente dev-disponibilidade): the two
      // stub driver personas have no rows in the coverage SSOT, so their
      // service areas come from fixtures. Keyed on BOTH the gate and the
      // stub profile ids — any other profile using this same hook
      // (business, professional) keeps the real path even with the flag
      // on, and with the gate off this branch is dead code in production
      // builds. Mutations below are NOT mocked, like every other action
      // in the dev-bypass packages.
      if (
        isDevAuthBypassEnabled() &&
        (profileId === DEV_BYPASS_DRIVER_PROFILE_ID ||
          profileId === DEV_BYPASS_MOTOBOY_PROFILE_ID)
      ) {
        return Promise.resolve(buildDevServiceAreas(profileId));
      }
      return serviceAreasService.getServiceAreas(profileId);
    },
    enabled: !!profileId,
  });
}

export function useCreateServiceArea() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateServiceAreaData) =>
      serviceAreasService.createServiceArea(data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["service-areas", variables.profile_id],
      });
      toast.success("Área de atendimento criada com sucesso");
    },
    onError: (error: Error) => {
      toast.error(getFriendlyErrorMessage(error, "Erro ao criar área de atendimento"));
    },
  });
}

export function useUpdateServiceArea() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      profileId,
      id,
      data,
    }: {
      profileId: string;
      id: string;
      data: UpdateServiceAreaData;
    }) => serviceAreasService.updateServiceArea(profileId, id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["service-areas", variables.profileId],
      });
      toast.success("Área de atendimento atualizada com sucesso");
    },
    onError: (error: Error) => {
      toast.error(getFriendlyErrorMessage(error, "Erro ao atualizar área de atendimento"));
    },
  });
}

export function useDeleteServiceArea() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      profileId,
      id,
    }: {
      profileId: string;
      id: string;
    }) => serviceAreasService.deleteServiceArea(profileId, id),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["service-areas", variables.profileId],
      });
      toast.success("Área de atendimento removida com sucesso");
    },
    onError: (error: Error) => {
      toast.error(getFriendlyErrorMessage(error, "Erro ao remover área de atendimento"));
    },
  });
}

export function useSetPrimaryServiceArea() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      profileId,
      serviceAreaId,
    }: {
      profileId: string;
      serviceAreaId: string;
    }) => serviceAreasService.setPrimaryServiceArea(profileId, serviceAreaId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["service-areas", variables.profileId],
      });
      toast.success("Área principal definida com sucesso");
    },
    onError: (error: Error) => {
      toast.error(getFriendlyErrorMessage(error, "Erro ao definir área principal"));
    },
  });
}
