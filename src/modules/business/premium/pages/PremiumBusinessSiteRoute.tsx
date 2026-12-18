import { useEffect, useState } from "react";
import { Navigate, Outlet, useParams } from "react-router-dom";
import { PageLoader } from "@/shared/components/loading/PageLoader";
import { PremiumBusinessSiteResolver } from "@/core/business/services/PremiumBusinessSiteResolver";
import { usePublicBusinessSnapshot, usePublicGastronomySnapshot } from "@/modules/business/public/hooks";
import { PremiumBusinessShell } from "@/modules/business/premium/components/PremiumBusinessShell";
import type { PremiumBusinessSiteContextValue } from "@/modules/business/premium/context/PremiumBusinessSiteContext";
import type { PublicSlugRouteParams } from "@/modules/business/public/types";

interface ResolutionState {
  readonly status: "loading" | "resolved" | "not-found" | "error";
  readonly snapshotParams?: PublicSlugRouteParams;
  readonly premiumSlug?: string;
}

export default function PremiumBusinessSiteRoute() {
  const { slug } = useParams<{ slug: string }>();
  const [resolution, setResolution] = useState<ResolutionState>({
    status: "loading",
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isMounted = true;

    async function resolvePremiumSlug() {
      if (!slug) {
        if (isMounted) {
          setResolution({ status: "not-found" });
        }
        return;
      }

      let resolved: Awaited<ReturnType<typeof PremiumBusinessSiteResolver.resolve>>;
      try {
        resolved = await PremiumBusinessSiteResolver.resolve(slug);
      } catch {
        // Falha de consulta/dados nao e link inexistente: sem
        // catch, a rejeicao prendia a tela no loader para sempre
        // (e null forcado viraria /404 falso).
        if (isMounted) {
          setResolution({ status: "error" });
        }
        return;
      }
      if (!isMounted) return;

      if (!resolved) {
        setResolution({ status: "not-found" });
        return;
      }

      setResolution({
        status: "resolved",
        premiumSlug: resolved.premiumSlug,
        snapshotParams: {
          state: resolved.territoryRoute.state,
          city: resolved.territoryRoute.city,
          territorySlug: resolved.territoryRoute.territorySlug,
          slug: resolved.territoryRoute.businessSlug,
        },
      });
    }

    void resolvePremiumSlug();

    return () => {
      isMounted = false;
    };
  }, [slug, attempt]);

  const snapshotParams = resolution.snapshotParams;

  const businessSnapshotQuery = usePublicBusinessSnapshot(snapshotParams ?? {});
  const gastronomySnapshotQuery = usePublicGastronomySnapshot(snapshotParams ?? {});

  if (resolution.status === "loading") {
    return <PageLoader fullScreen message="Abrindo link premium..." />;
  }

  if (resolution.status === "error") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
        <h1 className="mb-2 text-2xl font-bold">
          Não foi possível carregar a empresa
        </h1>
        <p className="mb-6">Houve uma falha ao buscar os dados. Tente novamente.</p>
        <button
          type="button"
          onClick={() => {
            setResolution({ status: "loading" });
            setAttempt((current) => current + 1);
          }}
          className="rounded-lg px-4 py-2 font-semibold"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (resolution.status === "not-found" || !snapshotParams || !resolution.premiumSlug) {
    return <Navigate to="/404" replace />;
  }

  const businessSnapshot = businessSnapshotQuery.data;
  const gastronomySnapshot = gastronomySnapshotQuery.data ?? null;
  const isLoadingSnapshots = businessSnapshotQuery.isLoading || gastronomySnapshotQuery.isLoading;

  if (isLoadingSnapshots) {
    return <PageLoader fullScreen message="Carregando dados da empresa..." />;
  }

<<<<<<< ours
  if (businessSnapshotQuery.isError) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 text-center">
        <h1 className="text-2xl font-bold mb-2">Não foi possível carregar a empresa</h1>
        <p className="mb-6">Houve uma falha na consulta. Isso não significa que a empresa não exista.</p>
        <button
          type="button"
          onClick={() => void businessSnapshotQuery.refetch()}
          className="rounded-lg bg-black px-4 py-2 font-semibold text-white"
=======
  // Falha de RPC nao e link inexistente: erro nao vira /404.
  if (businessSnapshotQuery.isError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
        <h1 className="mb-2 text-2xl font-bold">
          Não foi possível carregar a empresa
        </h1>
        <p className="mb-6">Houve uma falha ao buscar os dados. Tente novamente.</p>
        <button
          type="button"
          onClick={() => void businessSnapshotQuery.refetch()}
          className="rounded-lg px-4 py-2 font-semibold"
>>>>>>> theirs
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (!businessSnapshot) {
    return <Navigate to="/404" replace />;
  }

  const routes = PremiumBusinessSiteResolver.buildRoutes(resolution.premiumSlug);
  const hasGastronomy = businessSnapshot.verticals.activeVerticals.includes("gastronomy");

  const contextValue: PremiumBusinessSiteContextValue = {
    premiumSlug: resolution.premiumSlug,
    routes,
    businessSnapshot,
    gastronomySnapshot,
    hasGastronomy,
  };

  return (
    <PremiumBusinessShell
      snapshot={businessSnapshot}
      routes={routes}
      hasGastronomy={hasGastronomy}
    >
      <Outlet context={contextValue} />
    </PremiumBusinessShell>
  );
}
