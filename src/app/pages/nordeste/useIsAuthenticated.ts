import { useEffect, useState } from "react";

/** Diz se há sessão ativa, carregando o serviço de sessão sob demanda. */
export function useIsAuthenticated(): boolean {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  useEffect(() => {
    let disposed = false;
    let authRevision = 0;
    let unsubscribe: () => void = () => undefined;
    void import("@/core/session/services/SessionService").then(
      ({ SessionService }) => {
        if (disposed) return;
        unsubscribe = SessionService.onAuthStateChange((_event, session) => {
          authRevision += 1;
          if (!disposed) setIsAuthenticated(Boolean(session?.user));
        });
        const readRevision = authRevision;
        void SessionService.getCurrentUser().then((user) => {
          if (!disposed && authRevision === readRevision) setIsAuthenticated(Boolean(user));
        });
      },
      () => undefined,
    );
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, []);
  return isAuthenticated;
}
