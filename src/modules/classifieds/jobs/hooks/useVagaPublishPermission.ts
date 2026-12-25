import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSessionContext } from "@/core/session";
import { useVagasLocation } from "./useVagasLocation";
import {
  VagasPublishPermissionService,
  type VagaPublishPermission,
} from "../services/VagasPublishPermissionService";

const UNKNOWN_PERMISSION: VagaPublishPermission = {
  canPublish: false,
  isAdmin: false,
  retryable: true,
  reason: "UNKNOWN",
  message: VagasPublishPermissionService.getDeniedMessage("UNKNOWN"),
};

export function useVagaPublishPermission() {
  const { user, activeProfile } = useSessionContext();
  const { activeLocationId } = useVagasLocation();

  const query = useQuery({
    queryKey: [
      "vagas",
      "publish-permission",
      user?.id ?? null,
      activeProfile?.id ?? null,
      activeLocationId ?? null,
    ],
    queryFn: () =>
      VagasPublishPermissionService.evaluate({
        userId: user?.id,
        activeProfileId: activeProfile?.id,
        activeLocationId,
      }),
    // UNKNOWN é falha de leitura, não decisão: nunca fica "fresco" no cache,
    // senão o erro se congela como bloqueio por 60s sem caminho de retry.
    staleTime: (q) => (q.state.data?.retryable ? 0 : 60_000),
  });

  const permission = useMemo<VagaPublishPermission>(() => {
    if (query.data) return query.data;
    // Erro inesperado da query também é UNKNOWN (fail-closed, com retry),
    // nunca "validando" para sempre nem negativa definitiva.
    if (query.isError) return UNKNOWN_PERMISSION;
    return {
      canPublish: false,
      isAdmin: false,
      retryable: false,
      message: "Validando permissões...",
    };
  }, [query.data, query.isError]);

  return {
    permission,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}
