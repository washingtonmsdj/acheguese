import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Store } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import BusinessSEO from "@/core/business/components/seo/BusinessSEO";
import { BusinessService } from "@/core/business/services/BusinessService";
import { AnalyticsService } from "@/core/analytics/AnalyticsService";
import { BusinessUrlService } from "@/core/business/services/BusinessUrlService";
import { getPhysicalBusinessCoordinates } from "@/core/business/utils/physicalBusinessCoordinates";
import {
  resolvePublicOpenStatus,
  type BusinessHoursCheckState,
} from "@/core/business/utils/publicOpenStatus";
import { BusinessHoursService } from "@/core/business";
import { openBusinessDirectConversation } from "@/core/messaging";
import { buildLoginPath } from "@/core/auth/constants/authFlow";
import { useSessionContext } from "@/core/session/hooks/useSessionContext";
import { isPlatformCapabilityEnabled } from "@/shared/config/lifecycleRegistry";
import { useCanonicalBusinessFavorite } from "@/modules/business/hooks/useCanonicalBusinessFavorite";
import { useBusinessRecommendation } from "@/modules/business/hooks/useBusinessRecommendation";
import { useBusinessProducts } from "@/modules/business/hooks/useBusinessProducts";
import { usePublicBusinessSnapshot } from "@/modules/business/public/hooks";
import { LAUNCH_URLS } from "@/core/routing/config/territory";
import {
  buildModuleTerritoryUrl,
  buildPublicTerritoryBaseUrlFromInput,
  MODULE_SLUGS,
} from "@/core/routing/utils/territoryUrls";
import { buildGoogleMapsSearchUrl } from "@/shared/utils/contactLinks";
import { openSafeExternalUrl } from "@/shared/utils/safeRedirect";
import { TerritoryBusinessDetail } from "@/modules/business/company/pages/TerritoryBusinessDetail";
import type {
  BusinessExtended,
  NearbyBusiness,
  Product as CompanyProduct,
} from "@/modules/business/company/sections/types";
import type {
  BusinessOperationConfig,
  BusinessStatus,
} from "@/core/business/BusinessHoursService";

interface EmpresaDetailLandingPageProps {
  businessId?: string;
  routeParams?: {
    state?: string;
    city?: string;
    territorySlug?: string;
    slug?: string;
  };
  canonicalPathOverride?: string;
}

export default function EmpresaDetailLandingPage(
  props: EmpresaDetailLandingPageProps = {},
) {
  const urlParams = useParams<{
    state: string;
    city: string;
    territorySlug: string;
    slug: string;
  }>();
  const state = props.routeParams?.state ?? urlParams.state;
  const city = props.routeParams?.city ?? urlParams.city;
  const territorySlug =
    props.routeParams?.territorySlug ?? urlParams.territorySlug;
  const slug = props.routeParams?.slug ?? urlParams.slug;
  const navigate = useNavigate();
  const location = useLocation();
  const { user, activeProfile } = useSessionContext();
  const messagingEnabled = isPlatformCapabilityEnabled("messaging");

  const [nearbyError, setNearbyError] = useState(false);
  const [nearbyRetry, setNearbyRetry] = useState(0);
  const [hoursCheckState, setHoursCheckState] =
    useState<BusinessHoursCheckState>("pending");
  const [, setMessageLoading] = useState(false);

  const { data: snapshot, isLoading, isError, refetch } = usePublicBusinessSnapshot({
    state,
    city,
    territorySlug,
    slug,
  });
  const snapshotBusiness = (snapshot?.institutional.business as BusinessExtended | undefined) ?? null;
  const institutionalBusinessDataId = snapshot?.identity.businessId ?? undefined;
  // Estado assíncrono com dono: a rota troca de empresa sem remontar a
  // página, então relacionadas/horário da empresa anterior nunca podem
  // aparecer na atual enquanto a busca dela não resolve — sem dono
  // coincidente, vale ausência declarada (lista vazia / status do
  // snapshot), nunca o fato da outra empresa.
  const [nearbyState, setNearbyState] = useState<{
    ownerBusinessId: string;
    items: NearbyBusiness[];
  } | null>(null);
  const [hoursState, setHoursState] = useState<{
    ownerBusinessId: string;
    operationConfig: BusinessOperationConfig | null;
    businessHoursStatus: BusinessStatus | null;
  } | null>(null);
  const nearbyBusinesses =
    nearbyState && nearbyState.ownerBusinessId === snapshotBusiness?.id
      ? nearbyState.items
      : [];
  const operationConfig =
    hoursState && hoursState.ownerBusinessId === institutionalBusinessDataId
      ? hoursState.operationConfig
      : null;
  const businessHoursStatus =
    hoursState && hoursState.ownerBusinessId === institutionalBusinessDataId
      ? hoursState.businessHoursStatus
      : null;
  const trackedBusinessViews = useRef(new Set<string>());

  useEffect(() => {
    if (!institutionalBusinessDataId || !snapshotBusiness) return;
    if (activeProfile?.id === snapshotBusiness.profile_id) return;
    if (trackedBusinessViews.current.has(institutionalBusinessDataId)) return;

    trackedBusinessViews.current.add(institutionalBusinessDataId);
    void AnalyticsService.trackPageView("business", institutionalBusinessDataId);
  }, [activeProfile?.id, institutionalBusinessDataId, snapshotBusiness]);
  const {
    isFavorite,
    toggleFavorite,
    loading: favoriteLoading,
  } = useCanonicalBusinessFavorite(institutionalBusinessDataId);
  const {
    isRecommended,
    toggleRecommendation,
    loading: recommendationLoading,
  } = useBusinessRecommendation(institutionalBusinessDataId);
  const {
    products: rawProducts,
    isLoading: productsLoading,
    isError: productsError,
    refetch: refetchProducts,
  } = useBusinessProducts(snapshotBusiness?.id);

  const normalizedProducts = useMemo<CompanyProduct[]>(
    () =>
      rawProducts.map((product) => ({
        id: product.id,
        name: product.name,
        description: product.description || undefined,
        price: product.price,
        promotional_price: product.promotional_price,
        category: product.category || "Geral",
        image_url: product.image_url || null,
        featured: product.featured,
        active: product.active,
      })),
    [rawProducts],
  );

  useEffect(() => {
    let cancelled = false;

    const loadBusinessHoursState = async () => {
      if (!institutionalBusinessDataId) {
        setHoursCheckState("unavailable");
        return;
      }
      const ownerBusinessId = institutionalBusinessDataId;
      setHoursCheckState("pending");

      const [operationResult, statusResult] = await Promise.all([
        BusinessHoursService.getOperationConfig(ownerBusinessId),
        BusinessHoursService.getStatus(ownerBusinessId),
      ]);
      if (cancelled) return;

      setHoursState({
        ownerBusinessId,
        operationConfig: operationResult.error ? null : operationResult.data,
        businessHoursStatus: statusResult.error ? null : statusResult.data,
      });
      // Erro nao equivale a "sem fechamento temporario": o resolver
      // mantem o status desconhecido em vez de afirmar aberto.
      setHoursCheckState(
        operationResult.error || statusResult.error ? "error" : "ready",
      );
    };

    void loadBusinessHoursState();

    return () => {
      cancelled = true;
    };
  }, [institutionalBusinessDataId]);

  const resolvedOpenStatus = useMemo(
    () =>
      resolvePublicOpenStatus({
        base: snapshot?.institutional.openStatus ?? {
          open: null,
          todayHours: null,
        },
        hasOpeningHours: Boolean(
          snapshot?.institutional.openingHours &&
            Object.keys(snapshot.institutional.openingHours).length > 0,
        ),
        operationConfig,
        businessHoursStatus,
        checkState: hoursCheckState,
      }),
    [businessHoursStatus, hoursCheckState, operationConfig, snapshot],
  );

  useEffect(() => {
    let cancelled = false;

    const loadNearbyBusinesses = async () => {
      if (!snapshotBusiness?.id || !snapshotBusiness.category) {
        setNearbyError(false);
        return;
      }
      const ownerBusinessId = snapshotBusiness.id;
      setNearbyError(false);

      try {
        const similar = await BusinessService.getSimilarBusinesses(
          snapshotBusiness.profile_id || snapshotBusiness.id,
          snapshotBusiness.category,
          8,
        );
        const ids = similar
          .map((item) => item.id)
          .filter((item): item is string => Boolean(item));

        if (!ids.length) {
          if (!cancelled) {
            setNearbyState({ ownerBusinessId, items: [] });
            setNearbyError(false);
          }
          return;
        }

        const details = await BusinessService.getBusinessesByIds(ids);
        const detailsMap = new Map(details.map((item) => [item.id, item]));

        const mapped = (await Promise.all(similar
          .map(async (item) => {
            if (!item.id) return null;
            const detail = detailsMap.get(item.id);
            const routeContext =
              detail?.slug && detail?.geographic_path
                ? {
                    id: detail.id,
                    slug: detail.slug,
                    is_premium: detail.is_premium,
                    geographic_path: detail.geographic_path,
                  }
                : null;
            const canonicalUrl = routeContext
              ? BusinessUrlService.getCanonicalUrl(routeContext)
              : undefined;

            return {
              id: item.id,
              name: detail?.name || item.name || "Empresa",
              category: detail?.category || item.category || "Empresa",
              isOpen: undefined,
              canonicalUrl,
              logoUrl: detail?.logo ?? null,
              locationLabel: detail?.neighborhood ?? detail?.city ?? null,
            } satisfies NearbyBusiness;
          })))
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
          .slice(0, 4);

        if (!cancelled) {
          setNearbyState({ ownerBusinessId, items: mapped });
          setNearbyError(false);
        }
      } catch {
        // Erro != "sem relacionadas": a secao mostra falha + retry em
        // vez de sumir como se nao houvesse empresas proximas.
        if (!cancelled) {
          setNearbyState({ ownerBusinessId, items: [] });
          setNearbyError(true);
        }
      }
    };

    void loadNearbyBusinesses();

    return () => {
      cancelled = true;
    };
  }, [snapshotBusiness?.id, snapshotBusiness?.category, snapshotBusiness?.profile_id, nearbyRetry]);

  const handleShare = async () => {
    const shareData = {
      title: snapshotBusiness?.name ?? "Empresa",
      text: snapshotBusiness?.description || `Confira ${snapshotBusiness?.name ?? "esta empresa"}`,
      url: window.location.href,
    };

    if (typeof navigator.share === "function") {
      try {
        await navigator.share(shareData);
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard indisponível");
      }

      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copiado!");
    } catch {
      toast.error("Não foi possível compartilhar esta empresa.");
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-territory-canvas">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-64 sm:h-72 w-full rounded-2xl" />
          <div className="flex gap-4">
            <Skeleton className="h-20 w-20 rounded-xl" />
            <div className="flex-1 space-y-3">
              <Skeleton className="h-8 w-60" />
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-80" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Erro != ausente (#18 rebaseado onda28): outage do snapshot nao vira
  // "Empresa nao encontrada"; dado ja carregado vence refetch falho.
  if (isError && !snapshot) {
    return (
      <div className="min-h-screen bg-territory-canvas flex flex-col items-center justify-center px-4 text-center">
        <Store className="h-16 w-16 text-territory-muted/30 mb-4" />
        <h1 className="text-2xl font-bold text-territory-ink mb-2">Não foi possível carregar a empresa</h1>
        <p className="text-territory-muted mb-6">
          Houve uma falha na consulta. Isso não significa que a empresa não exista.
        </p>
        <Button
          onClick={() => void refetch()}
          className="bg-territory-sun hover:bg-territory-sun/90 text-territory-ink font-semibold rounded-lg"
        >
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (!snapshot || !snapshotBusiness) {
    return (
      <div className="min-h-screen bg-territory-canvas flex flex-col">
        <nav className="sticky top-0 z-50 bg-territory-surface/95 backdrop-blur-md border-b border-territory-border">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 flex items-center h-14">
            <button
              onClick={() => navigate(-1)}
              className="flex items-center gap-2 text-territory-muted hover:text-territory-ink transition-colors"
            >
              <ArrowLeft className="h-5 w-5" />
              <span className="text-sm font-medium">Voltar</span>
            </button>
          </div>
        </nav>
        <div className="flex-1 flex flex-col items-center justify-center px-4 text-center">
          <Store className="h-16 w-16 text-territory-muted/30 mb-4" />
          <h1 className="text-2xl font-bold text-territory-ink mb-2">Empresa não encontrada</h1>
          <p className="text-territory-muted mb-6">
            A empresa que você procura não existe ou foi removida.
          </p>
          <Button
            onClick={() => navigate(LAUNCH_URLS.business)}
            className="bg-territory-sun hover:bg-territory-sun/90 text-territory-ink font-semibold rounded-lg"
          >
            <ArrowLeft className="h-4 w-4 mr-2" /> Ver empresas
          </Button>
        </div>
      </div>
    );
  }

  const business = snapshotBusiness;
  const institutional = snapshot.institutional;
  const products = normalizedProducts;
  const displayNearbyBusinesses = nearbyBusinesses;
  const openStatus = resolvedOpenStatus;

  const canMessageBusiness =
    messagingEnabled && activeProfile?.id !== business.profile_id;

  const handleMessage = async () => {
    if (!institutionalBusinessDataId) {
      toast.error("Não foi possível iniciar a conversa com esta empresa.");
      return;
    }

    if (!user) {
      const returnTo = `${location.pathname}${location.search}`;
      navigate(buildLoginPath(returnTo));
      return;
    }

    if (!activeProfile) {
      toast.error("Selecione um perfil ativo para enviar mensagens.");
      navigate("/conta");
      return;
    }

    if (activeProfile.id === business.profile_id) {
      toast.info("Esta é a sua empresa.");
      return;
    }

    setMessageLoading(true);
    try {
      const threadPath = await openBusinessDirectConversation({
        profileId: activeProfile.id,
        businessId: institutionalBusinessDataId,
      });
      navigate(threadPath);
    } catch {
      toast.error("Não foi possível iniciar a conversa.");
    } finally {
      setMessageLoading(false);
    }
  };

  const physicalRouteCoordinates = getPhysicalBusinessCoordinates(business);
  const physicalAddressTarget =
    institutional.addressText?.trim() ||
    business.business_address?.trim() ||
    business.address?.street?.trim() ||
    null;
  const routeDestination = physicalRouteCoordinates
    ? `${physicalRouteCoordinates.latitude},${physicalRouteCoordinates.longitude}`
    : physicalAddressTarget
      ? [physicalAddressTarget, institutional.locationText?.trim()]
          .filter(Boolean)
          .join(" ")
      : null;
  const handleRoute = routeDestination
    ? () => {
        openSafeExternalUrl(buildGoogleMapsSearchUrl(routeDestination), {
          context: "company-detail-route",
        });
      }
    : undefined;
  const robotsContent = snapshot.seo.robots;
  const territoryName = territorySlug
    ? territorySlug
        .split("-")
        .map((part, index) =>
          index > 0 && ["da", "de", "do", "das", "dos"].includes(part)
            ? part
            : `${part.charAt(0).toUpperCase()}${part.slice(1)}`,
        )
        .join(" ")
    : business.location?.name || institutional.locationText || "Território";
  const territoryUrl =
    state && city
      ? buildPublicTerritoryBaseUrlFromInput(state, city, territorySlug)
      : LAUNCH_URLS.portal;
  const businessDirectoryUrl = buildModuleTerritoryUrl(
    MODULE_SLUGS.business,
    territoryUrl,
  );

  return (
    <>
      <BusinessSEO
        name={business.name}
        description={snapshot.seo.description}
        image={business.banner_url || business.logo_url}
        url={`${window.location.origin}${props.canonicalPathOverride ?? snapshot.seo.canonical}`}
        category={business.category}
        rating={institutional.rating}
        reviewCount={institutional.reviewCount}
        address={institutional.addressText || ""}
        phone={institutional.phone}
        email={institutional.email}
        website={institutional.website}
        city={city}
        state={state}
        latitude={typeof business.address === "object" ? business.address?.latitude : undefined}
        longitude={typeof business.address === "object" ? business.address?.longitude : undefined}
        openingHours={institutional.openingHours}
        paymentMethods={business.formas_pagamento ? [...business.formas_pagamento] : undefined}
        schemaType={snapshot.seo.schemaType}
        robots={robotsContent}
      />

      <TerritoryBusinessDetail
        business={business}
        institutional={institutional}
        products={products}
        productsLoading={productsLoading}
        productsError={productsError}
        onRetryProducts={() => void refetchProducts()}
        nearbyBusinesses={displayNearbyBusinesses}
        nearbyError={nearbyError}
        onRetryNearby={() => setNearbyRetry((value) => value + 1)}
        openStatus={openStatus}
        territoryName={territoryName}
        territoryUrl={territoryUrl}
        businessDirectoryUrl={businessDirectoryUrl}
        isFavorite={isFavorite}
        favoriteLoading={favoriteLoading}
        isRecommended={isRecommended}
        recommendationLoading={recommendationLoading}
        onToggleFavorite={() => void toggleFavorite()}
        onToggleRecommendation={() => void toggleRecommendation()}
        onShare={() => void handleShare()}
        onRoute={handleRoute}
        onMessage={canMessageBusiness ? () => void handleMessage() : undefined}
      />
    </>
  );
}
