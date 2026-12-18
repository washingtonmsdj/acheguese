import { useEffect, useState } from "react";
import { Navigate, Outlet, useParams } from "react-router-dom";
import { PageLoader } from "@/shared/components/loading/PageLoader";
import { Button } from "@/shared/components/ui/button";
import { PremiumBusinessSiteResolver } from "@/core/business/services/PremiumBusinessSiteResolver";
import { usePublicBusinessSnapshot, usePublicGastronomySnapshot } from "@/modules/business/public/hooks";
import { PremiumBusinessShell } from "@/modules/business/premium/components/PremiumBusinessShell";
import type { PremiumBusinessSiteContextValue } from "@/modules/business/premium/context/PremiumBusinessSiteContext";
import type { PublicSlugRouteParams } from "@/modules/business/public/types";

interface ResolutionState {
  readonly slug: string | undefined;
  readonly status: "loading" | "resolved" | "not-found" | "error";
  readonly snapshotParams?: PublicSlugRouteParams;
  readonly premiumSlug?: string;
}

function MiniSiteError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-sm text-muted-foreground">
        Não foi possível abrir o mini-site agora. Verifique sua conexão e tente novamente.
      </p>
      <Button type="button" variant="outline" onClick={onRetry}>
        Tentar novamente
      </Button>
    </div>
  );
}

export default function PremiumBusinessSiteRoute() {
  const { slug } = useParams<{ slug: string }>();
  const [attempt, setAttempt] = useState(0);
  const [resolution, setResolution] = useState<ResolutionState>({
    slug,
    status: "loading",
  });

  useEffect(() => {
    let isMounted = true;

    async function resolvePremiumSlug() {
      if (!slug) {
        if (isMounted) {
          setResolution({ slug, status: "not-found" });
        }
        return;
      }

      setResolution({ slug, status: "loading" });

      try {
        const resolved = await PremiumBusinessSiteResolver.resolve(slug);
        if (!isMounted) return;

        if (!resolved) {
          setResolution({ slug, status: "not-found" });
          return;
        }

        setResolution({
          slug,
          status: "resolved",
          premiumSlug: resolved.premiumSlug,
          snapshotParams: {
            state: resolved.territoryRoute.state,
            city: resolved.territoryRoute.city,
            territorySlug: resolved.territoryRoute.territorySlug,
            slug: resolved.territoryRoute.businessSlug,
          },
        });
      } catch {
        // Erro de leitura não é slug inexistente: sem isto a rejeição
        // ficava sem dono e a tela travava em "Abrindo link premium...".
        if (isMounted) {
          setResolution({ slug, status: "error" });
        }
      }
    }

    void resolvePremiumSlug();

    return () => {
      isMounted = false;
    };
  }, [slug, attempt]);

  // Estado de outro slug nunca é exibido: ao trocar de empresa o
  // mini-site anterior sai da tela já no primeiro render do novo slug.
  const currentResolution: ResolutionState =
    resolution.slug === slug ? resolution : { slug, status: "loading" };
  const snapshotParams =
    currentResolution.status === "resolved" ? currentResolution.snapshotParams : undefined;

  const businessSnapshotQuery = usePublicBusinessSnapshot(snapshotParams ?? {});
  const gastronomySnapshotQuery = usePublicGastronomySnapshot(snapshotParams ?? {});

  if (currentResolution.status === "loading") {
    return <PageLoader fullScreen message="Abrindo link premium..." />;
  }

  if (currentResolution.status === "error") {
    return <MiniSiteError onRetry={() => setAttempt((value) => value + 1)} />;
  }

  if (
    currentResolution.status === "not-found" ||
    !snapshotParams ||
    !currentResolution.premiumSlug
  ) {
    return <Navigate to="/404" replace />;
  }

  const businessSnapshot = businessSnapshotQuery.data;
  const gastronomySnapshot = gastronomySnapshotQuery.data ?? null;
  const isLoadingSnapshots = businessSnapshotQuery.isLoading || gastronomySnapshotQuery.isLoading;

  if (isLoadingSnapshots) {
    return <PageLoader fullScreen message="Carregando dados da empresa..." />;
  }

  if (businessSnapshotQuery.isError) {
    return (
      <MiniSiteError
        onRetry={() => {
          void businessSnapshotQuery.refetch();
          void gastronomySnapshotQuery.refetch();
        }}
      />
    );
  }

  if (!businessSnapshot) {
    return <Navigate to="/404" replace />;
  }

  const routes = PremiumBusinessSiteResolver.buildRoutes(currentResolution.premiumSlug);
  const hasGastronomy = businessSnapshot.verticals.activeVerticals.includes("gastronomy");

  const contextValue: PremiumBusinessSiteContextValue = {
    premiumSlug: currentResolution.premiumSlug,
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
