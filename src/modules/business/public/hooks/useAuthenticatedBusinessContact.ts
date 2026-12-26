import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  attachAuthenticatedBusinessContact,
  PublicSnapshotRpcService,
} from "@/core/business/services/PublicSnapshotRpcService";
import type {
  PublicBusinessSnapshot,
  PublicGastronomySnapshot,
} from "@/core/business/types/publicSnapshots";
import { useSessionUserId } from "@/core/session/hooks/useSessionUserId";

const FIVE_MINUTES = 5 * 60 * 1000;

/**
 * Junta ao snapshot público o contato que a sessão atual pode ver. Visitante
 * não consulta (o broker sempre recusa) e a página não espera pela resposta.
 * A chave leva o usuário: trocar de conta nunca reaproveita o contato da outra.
 */
export function useAuthenticatedBusinessContact<
  TSnapshot extends PublicBusinessSnapshot | PublicGastronomySnapshot,
>(snapshot: TSnapshot | null | undefined) {
  const userId = useSessionUserId();
  const businessDataId =
    snapshot?.institutional.business.business_data_id ??
    snapshot?.identity.businessId ??
    null;

  const { data: contact, isLoading } = useQuery({
    queryKey: ["business-contact", userId, businessDataId],
    queryFn: () =>
      PublicSnapshotRpcService.getAuthenticatedBusinessContact(
        businessDataId ?? "",
      ),
    enabled: Boolean(userId && businessDataId),
    staleTime: FIVE_MINUTES,
  });

  const data = useMemo(
    () =>
      snapshot && userId && contact
        ? attachAuthenticatedBusinessContact(snapshot, contact)
        : snapshot,
    [contact, snapshot, userId],
  );

  return { data, isContactLoading: isLoading };
}
