import { useEffect, useState } from "react";
import { useSessionContext } from "@/core/session";
import { CapabilityPreviewService } from "@/core/authorization/services/CapabilityPreviewService";

interface AdminGuardResult {
  profileId: string;
  canModerate: boolean;
}

/**
 * Guard de moderação fail-closed:
 * - o resultado é chaveado pelo perfil comandado — trocar de perfil volta
 *   para "verificando" em vez de herdar o `canModerate` do perfil anterior;
 * - resposta atrasada de um perfil anterior nunca sobrescreve o atual;
 * - erro na leitura de capacidade nega (nunca trava em "verificando" nem
 *   mantém um `true` velho).
 */
export function useAdminGuard() {
  const { activeProfile, isLoading: sessionLoading } = useSessionContext();
  const profileId = activeProfile?.id ?? null;
  const [result, setResult] = useState<AdminGuardResult | null>(null);

  useEffect(() => {
    if (sessionLoading || !profileId) return;

    let cancelled = false;
    CapabilityPreviewService.canDisplayAction(
      profileId,
      "moderateContent",
      {},
    ).then(
      (allowed) => {
        if (!cancelled) {
          setResult({ profileId, canModerate: allowed === true });
        }
      },
      () => {
        if (!cancelled) {
          setResult({ profileId, canModerate: false });
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [profileId, sessionLoading]);

  if (sessionLoading) {
    return { canModerate: null, isChecking: true };
  }
  if (!profileId) {
    return { canModerate: false, isChecking: false };
  }

  const canModerate =
    result?.profileId === profileId ? result.canModerate : null;
  return { canModerate, isChecking: canModerate === null };
}
