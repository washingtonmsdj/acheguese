import { useCallback, useEffect, useRef, useState } from "react";

import {
  AuthIdentityService,
  type LinkedAuthProviders,
} from "@/core/auth/services/AuthIdentityService";
import { SessionState } from "@/core/session/state/SessionState";
import { logger } from "@/shared/utils/logger";

const EMPTY_PROVIDERS: LinkedAuthProviders = {
  providers: [],
  hasPassword: false,
  hasGoogle: false,
};

function currentSessionUserId(): string | null {
  return SessionState.getState().user?.id ?? null;
}

/**
 * Linked providers belong to one account. The result is bound to the
 * SessionState user id (the session SSOT): when the account changes or the
 * session ends while this hook stays mounted, the previous account's methods
 * are cleared immediately, in-flight responses for it are discarded, and the
 * new account is read from scratch. Nothing is ever presented as resolved
 * for an account it was not read from.
 */
export function useLinkedAuthProviders() {
  const [data, setData] = useState<{
    userId: string;
    providers: LinkedAuthProviders;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{
    userId: string;
    message: string;
  } | null>(null);
  const [sessionUserId, setSessionUserId] = useState<string | null>(
    currentSessionUserId,
  );
  const mountedRef = useRef(true);
  const refreshRequestIdRef = useRef(0);

  const refresh = useCallback(async () => {
    const expectedUserId = currentSessionUserId();
    const requestId = refreshRequestIdRef.current + 1;
    refreshRequestIdRef.current = requestId;

    if (expectedUserId === null) {
      if (mountedRef.current) {
        setData(null);
        setError(null);
        setLoading(false);
      }
      return;
    }

    if (mountedRef.current) {
      setLoading(true);
      setError(null);
      setData(null);
    }

    const isCurrentRequest = () =>
      mountedRef.current &&
      requestId === refreshRequestIdRef.current &&
      currentSessionUserId() === expectedUserId;

    try {
      const nextData = await AuthIdentityService.getLinkedProviders();
      if (!isCurrentRequest()) return;
      setData({ userId: expectedUserId, providers: nextData });
    } catch (cause) {
      if (!isCurrentRequest()) return;
      logger.error("useLinkedAuthProviders.refresh", cause);
      setData(null);
      setError({
        userId: expectedUserId,
        message: "Não foi possível consultar os métodos de acesso vinculados.",
      });
    } finally {
      if (isCurrentRequest()) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = SessionState.subscribe(() => {
      if (mountedRef.current) setSessionUserId(currentSessionUserId());
    });
    return () => {
      mountedRef.current = false;
      refreshRequestIdRef.current += 1;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, sessionUserId]);

  // A result read for another account is never exposed, not even for the
  // render between the session change and the refetch effect.
  const ownData =
    data !== null && data.userId === sessionUserId ? data.providers : null;
  const resolvedData = ownData ?? EMPTY_PROVIDERS;
  const ownError =
    error !== null && error.userId === sessionUserId ? error.message : null;

  return {
    ...resolvedData,
    loading:
      loading ||
      (sessionUserId !== null && ownData === null && ownError === null),
    error: ownError,
    isResolved: ownData !== null && ownError === null,
    refresh,
  };
}
