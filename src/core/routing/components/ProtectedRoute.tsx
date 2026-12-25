import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Helmet } from "react-helmet-async";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import { MfaStepUpGate } from "@/core/auth/components/MfaStepUpGate";
import { messagingRoutes } from "@/core/messaging/routes/messagingRoutes";
import { ACCOUNT_SETTINGS_SHELL_PATHS } from "@/core/routing/config/account";
import { PrivacySettingsService } from "@/core/privacy/services/PrivacySettingsService";
import { useSessionContext } from "@/core/session";

export interface ProtectedRouteProps {
  children?: ReactNode;
  loadingLabel?: string;
}

/**
 * Everything behind this gate is a private, logged-in surface (account,
 * messages, notifications, business signup, Central). It must never be
 * indexed: pages that only set a <title> in their own Helmet — or none —
 * inherit this robots rule from the gate itself, so a new protected page
 * is noindex by construction instead of by per-page discipline.
 */
function ProtectedContent({ children }: { children?: ReactNode }) {
  return (
    <>
      <Helmet>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      {children ? <>{children}</> : <Outlet />}
    </>
  );
}

const PRIVACY_ACCOUNT_PATH = "/conta/privacidade";
const MESSAGING_INBOX_PATH = messagingRoutes.inbox();
const PRIVACY_ACCESS_GATE_RETRIES = 2;
const RESTRICTED_DELETION_STATUSES = new Set([
  "scheduled",
  "processing",
  "failed",
  "completed",
]);

function AccessLoading({
  label,
  ownsMainLandmark = false,
}: {
  label: string;
  ownsMainLandmark?: boolean;
}) {
  const LoadingElement = ownsMainLandmark ? "main" : "div";

  return (
    <LoadingElement
      id={ownsMainLandmark ? "main-content" : undefined}
      className="flex min-h-[60vh] items-center justify-center px-4"
      tabIndex={ownsMainLandmark ? -1 : undefined}
    >
      <div role="status" aria-live="polite" className="space-y-3 text-center">
        <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <p className="text-sm text-muted-foreground">{label}</p>
      </div>
    </LoadingElement>
  );
}

/**
 * Authentication and operational-account boundary for client-side routes.
 *
 * Accounts with a pending deletion lifecycle may remain authenticated only to
 * reach the privacy recovery surface. Every other protected route waits for a
 * fresh status response and fails closed when that authority is unavailable.
 * Bounded rechecks prevent a transient transport failure from being mistaken
 * for authoritative unavailability; repeated failure still takes the same
 * fail-closed privacy route, carrying the intended destination so the
 * recovery surface can return the user there only after a fresh confirmed
 * status — never by blindly re-entering this gate.
 * Database access is independently enforced by RLS and the server-side
 * operational-account boundaries.
 */
export function ProtectedRoute({
  children,
  loadingLabel = "Verificando acesso...",
}: ProtectedRouteProps) {
  const { user, isLoading } = useSessionContext();
  const location = useLocation();
  const redirectPath = `${location.pathname}${location.search}${location.hash}`;
  const isPrivacySurface = location.pathname === PRIVACY_ACCOUNT_PATH;
  // Mensagens e conta/settings: o shell nao declara marco nem alvo de
  // skip nessas rotas, entao o loading do gate declara o <main> que a
  // pagina resolvida declararia (mutuamente exclusivos, mesmo id).
  const protectedRouteOwnsMainLandmark =
    location.pathname === MESSAGING_INBOX_PATH ||
    location.pathname.startsWith(`${MESSAGING_INBOX_PATH}/`) ||
    ACCOUNT_SETTINGS_SHELL_PATHS.has(location.pathname);

  const deletionStatusQuery = useQuery({
    queryKey: ["deletion-status", user?.id],
    queryFn: () => PrivacySettingsService.getDeletionStatus(user!.id),
    enabled: Boolean(user?.id) && !isLoading && !isPrivacySurface,
    retry: PRIVACY_ACCESS_GATE_RETRIES,
    retryDelay: (attemptIndex) => 500 * (attemptIndex + 1),
    staleTime: 0,
    refetchOnMount: "always",
  });

  if (isLoading) {
    return (
      <AccessLoading
        label={loadingLabel}
        ownsMainLandmark={protectedRouteOwnsMainLandmark}
      />
    );
  }

  if (!user) {
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(redirectPath)}`}
        replace
        state={{ redirectTo: redirectPath }}
      />
    );
  }

  // A superfície de privacidade (recuperação de exclusão) permanece
  // acessível sem step-up: é a saída de contas restritas. Todas as
  // demais rotas protegidas passam pelo gate MFA AAL1→AAL2.
  if (isPrivacySurface) {
    return <ProtectedContent>{children}</ProtectedContent>;
  }

  if (deletionStatusQuery.isPending || deletionStatusQuery.isFetching) {
    return (
      <AccessLoading
        label={loadingLabel}
        ownsMainLandmark={protectedRouteOwnsMainLandmark}
      />
    );
  }

  if (deletionStatusQuery.isError) {
    return (
      <Navigate
        to={PRIVACY_ACCOUNT_PATH}
        replace
        state={{ accountStateUnavailable: true, returnTo: redirectPath }}
      />
    );
  }

  const accountRestricted = Boolean(
    deletionStatusQuery.data?.status &&
      RESTRICTED_DELETION_STATUSES.has(deletionStatusQuery.data.status),
  );

  if (accountRestricted) {
    return (
      <Navigate
        to={PRIVACY_ACCOUNT_PATH}
        replace
        state={{ restrictedByAccountDeletion: true }}
      />
    );
  }

  return (
    <MfaStepUpGate>
      <ProtectedContent>{children}</ProtectedContent>
    </MfaStepUpGate>
  );
}

export default ProtectedRoute;
