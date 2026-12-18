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
import { resolvePublicOpenStatus } from "@/core/business/utils/publicOpenStatus";
import { openBusinessDirectConversation } from "@/core/messaging";
import { buildLoginPath } from "@/core/auth/constants/authFlow";
import { useSessionContext } from "@/core/session/hooks/useSessionContext";
import { isPlatformCapabilityEnabled } from "@/app/config/lifecycleRegistry";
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
<<<<<<< ours
import { appendRelatedItems } from "@/shared/utils/relatedPagination";
import { TerritoryBusinessDetail } from "@/modules/business/company/pages/TerritoryBusinessDetail";
=======
import {
  TerritoryBusinessDetail,
  type TerritoryBusinessContactClickType,
} from "@/modules/business/company/pages/TerritoryBusinessDetail";
>>>>>>> theirs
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

  const [nearbyBusinesses, setNearbyBusinesses] = useState<NearbyBusiness[]>([]);
<<<<<<< ours
<<<<<<< ours
  const [nearbyError, setNearbyError] = useState(false);
  const [nearbyRetry, setNearbyRetry] = useState(0);
=======
  // Onda 282: relacionados paginados — total honesto, cursor, erro ≠ vazio.
  const [relatedTotal, setRelatedTotal] = useState<number | null>(null);
  const [relatedCursor, setRelatedCursor] = useState<string | null>(null);
  const [relatedHasMore, setRelatedHasMore] = useState(false);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [relatedError, setRelatedError] = useState(false);
  const relatedRequestRef = useRef(0);
>>>>>>> theirs
  const [operationConfig, setOperationConfig] = useState<BusinessOperationConfig | null>(null);
  const [businessHoursStatus, setBusinessHoursStatus] = useState<BusinessStatus | null>(null);
  const [hoursCheckState, setHoursCheckState] =
    useState<BusinessHoursCheckState>("pending");
=======
  // Erro/loading de horário é "não confirmado", nunca aberto por omissão:
  // cada leitura carrega se provou o resultado (onda 295A).
  const [hoursState, setHoursState] = useState<{
    operationKnown: boolean;
    operationConfig: BusinessOperationConfig | null;
    statusKnown: boolean;
    status: BusinessStatus | null;
    hasError: boolean;
  }>({ operationKnown: false, operationConfig: null, statusKnown: false, status: null, hasError: false });
  const [hoursReloadNonce, setHoursReloadNonce] = useState(0);
>>>>>>> theirs
  const [, setMessageLoading] = useState(false);

<<<<<<< ours
  const { data: snapshot, isLoading, isError, refetch } = usePublicBusinessSnapshot({
=======
  const {
    data: snapshot,
    isLoading,
    isError: hasSnapshotError,
    refetch: refetchSnapshot,
  } = usePublicBusinessSnapshot({
>>>>>>> theirs
    state,
    city,
    territorySlug,
    slug,
  });
  const snapshotBusiness = (snapshot?.institutional.business as BusinessExtended | undefined) ?? null;
  const institutionalBusinessDataId = snapshot?.identity.businessId ?? undefined;
  const trackedBusinessViews = useRef(new Set<string>());

  useEffect(() => {
    if (!institutionalBusinessDataId || !snapshotBusiness) return;
    if (activeProfile?.id === snapshotBusiness.profile_id) return;
    if (trackedBusinessViews.current.has(institutionalBusinessDataId)) return;

    trackedBusinessViews.current.add(institutionalBusinessDataId);
    void AnalyticsService.trackPageView("business", institutionalBusinessDataId);
  }, [activeProfile?.id, institutionalBusinessDataId, snapshotBusiness]);
<<<<<<< ours
  const { isFavorite, toggleFavorite, loading: favoriteLoading } =
    useCanonicalBusinessFavorite(institutionalBusinessDataId);
=======

  // Cliques de contato alimentam as métricas que a Central exibe
  // (WhatsApp/telefone/Como chegar); o dono não conta, como no page_view.
  const handleContactClick = (type: TerritoryBusinessContactClickType) => {
    if (!institutionalBusinessDataId || !snapshotBusiness) return;
    if (activeProfile?.id === snapshotBusiness.profile_id) return;
    void AnalyticsService.trackClick(institutionalBusinessDataId, type);
  };
  const { isFavorite, toggleFavorite } = useCanonicalBusinessFavorite(
    institutionalBusinessDataId,
  );
>>>>>>> theirs
  const {
    isRecommended,
    toggleRecommendation,
    loading: recommendationLoading,
  } = useBusinessRecommendation(institutionalBusinessDataId);
<<<<<<< ours
  const {
    products: rawProducts,
    isError: productsError,
    refetch: refetchProducts,
  } = useBusinessProducts(snapshotBusiness?.id);
=======
  const { products: rawProducts, isError: productsError, refetch: refetchProducts } = useBusinessProducts(snapshotBusiness?.id);
>>>>>>> theirs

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
      // Troca de empresa invalida a checagem anterior: fechamento
      // temporario de outra empresa nunca vale para esta.
      setOperationConfig(null);
      setBusinessHoursStatus(null);
      if (!institutionalBusinessDataId) {
<<<<<<< ours
        setHoursCheckState("unavailable");
=======
        setHoursState({ operationKnown: false, operationConfig: null, statusKnown: false, status: null, hasError: false });
>>>>>>> theirs
        return;
      }
      setHoursCheckState("pending");

<<<<<<< ours
      const [operationResult, statusResult] = await Promise.all([
        BusinessHoursService.getOperationConfig(institutionalBusinessDataId),
        BusinessHoursService.getStatus(institutionalBusinessDataId),
      ]);
      if (cancelled) return;

      setOperationConfig(operationResult.error ? null : operationResult.data);
      setBusinessHoursStatus(statusResult.error ? null : statusResult.data);
      // Erro nao equivale a "sem fechamento temporario": o resolver
      // mantem o status desconhecido em vez de afirmar aberto.
      setHoursCheckState(
        operationResult.error || statusResult.error ? "error" : "ready",
      );
=======
      setHoursState({ operationKnown: false, operationConfig: null, statusKnown: false, status: null, hasError: false });
      try {
        const [operationResult, statusResult] = await Promise.all([
          BusinessHoursService.getOperationConfig(institutionalBusinessDataId),
          BusinessHoursService.getStatus(institutionalBusinessDataId),
        ]);
        if (cancelled) return;

        setHoursState({
          operationKnown: !operationResult.error,
          operationConfig: operationResult.error ? null : operationResult.data,
          statusKnown: !statusResult.error,
          status: statusResult.error ? null : statusResult.data,
          hasError: Boolean(operationResult.error || statusResult.error),
        });
      } catch {
        if (!cancelled) {
          setHoursState({ operationKnown: false, operationConfig: null, statusKnown: false, status: null, hasError: true });
        }
      }
>>>>>>> theirs
    };

    void loadBusinessHoursState();

    return () => {
      cancelled = true;
    };
<<<<<<< ours
  }, [institutionalBusinessDataId]);
=======
  }, [institutionalBusinessDataId, hoursReloadNonce]);
>>>>>>> theirs

  const resolvedOpenStatus = useMemo(
    () =>
      resolvePublicOpenStatus({
<<<<<<< ours
        base: snapshot?.institutional.openStatus ?? {
          open: null,
          todayHours: null,
        },
=======
        base: snapshot?.institutional.openStatus ?? { open: null, todayHours: null },
        operationConfig: hoursState.operationConfig,
        operationKnown: hoursState.operationKnown,
        status: hoursState.status,
        statusKnown: hoursState.statusKnown,
>>>>>>> theirs
        hasOpeningHours: Boolean(
          snapshot?.institutional.openingHours &&
            Object.keys(snapshot.institutional.openingHours).length > 0,
        ),
<<<<<<< ours
        operationConfig,
        businessHoursStatus,
        checkState: hoursCheckState,
      }),
    [businessHoursStatus, hoursCheckState, operationConfig, snapshot],
=======
      }),
    [hoursState, snapshot],
>>>>>>> theirs
  );

<<<<<<< ours
  useEffect(() => {
    let cancelled = false;

    const loadNearbyBusinesses = async () => {
      if (!snapshotBusiness?.id || !snapshotBusiness.category) {
        setNearbyBusinesses([]);
        setNearbyError(false);
        return;
      }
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
            setNearbyBusinesses([]);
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
              rating: detail?.rating || 0,
              isOpen: undefined,
              canonicalUrl,
              logoUrl: detail?.logo ?? null,
              locationLabel: detail?.neighborhood ?? detail?.city ?? null,
            } satisfies NearbyBusiness;
          })))
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
          .slice(0, 4);

        if (!cancelled) {
          setNearbyBusinesses(mapped);
          setNearbyError(false);
        }
      } catch {
        // Erro != "sem relacionadas": a secao mostra falha + retry em
        // vez de sumir como se nao houvesse empresas proximas.
        if (!cancelled) {
          setNearbyBusinesses([]);
          setNearbyError(true);
        }
=======
  const RELATED_PAGE_SIZE = 3;

  const loadRelatedBusinesses = async (cursor: string | null) => {
    if (!snapshotBusiness?.id || !snapshotBusiness.category) {
      setNearbyBusinesses([]);
      setRelatedTotal(null);
      setRelatedCursor(null);
      setRelatedHasMore(false);
      setRelatedError(false);
      return;
    }

    const requestId = ++relatedRequestRef.current;
    setRelatedLoading(true);
    setRelatedError(false);
    try {
      const page = await BusinessService.getSimilarBusinessesPage(
        snapshotBusiness.profile_id || snapshotBusiness.id,
        snapshotBusiness.category,
        { limit: RELATED_PAGE_SIZE, cursor },
      );
      const ids = page.items
        .map((item) => item.id)
        .filter((item): item is string => Boolean(item));

      const details = ids.length
        ? await BusinessService.getBusinessesByIds(ids)
        : [];
      const detailsMap = new Map(details.map((item) => [item.id, item]));

      const mapped = page.items
        .map((item) => {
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
            rating: detail?.rating || 0,
            isOpen: undefined,
            canonicalUrl,
            logoUrl: detail?.logo ?? null,
            locationLabel: detail?.neighborhood ?? detail?.city ?? null,
          } satisfies NearbyBusiness;
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (relatedRequestRef.current !== requestId) return;
      setNearbyBusinesses((current) =>
        cursor === null
          ? mapped
          : appendRelatedItems(current, mapped, (item) => item.id),
      );
      // Total honesto só da primeira página (count sem cursor).
      if (cursor === null) setRelatedTotal(page.total);
      setRelatedCursor(page.nextCursor);
      setRelatedHasMore(page.hasMore);
    } catch {
      if (relatedRequestRef.current !== requestId) return;
      // Erro ≠ vazio: mantém o já carregado e sinaliza para retry.
      setRelatedError(true);
    } finally {
      if (relatedRequestRef.current === requestId) {
        setRelatedLoading(false);
>>>>>>> theirs
      }
    }
  };

<<<<<<< ours
    return () => {
      cancelled = true;
    };
  }, [snapshotBusiness?.id, snapshotBusiness?.category, snapshotBusiness?.profile_id, nearbyRetry]);
=======
  useEffect(() => {
    setNearbyBusinesses([]);
    setRelatedTotal(null);
    setRelatedCursor(null);
    setRelatedHasMore(false);
    void loadRelatedBusinesses(null);
    // loadRelatedBusinesses lê snapshotBusiness; deps abaixo são a chave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshotBusiness?.id, snapshotBusiness?.category, snapshotBusiness?.profile_id]);
>>>>>>> theirs

  // Favorito/compartilhamento alimentam as métricas da Central; só contam
  // após sucesso real (toggle confirmado / share concluído / link copiado)
  // e o dono não conta, como no page_view e nos cliques de contato.
  const isBusinessOwner =
    Boolean(activeProfile?.id) &&
    activeProfile?.id === snapshotBusiness?.profile_id;

  const handleToggleFavorite = async () => {
    let nextIsFavorite: boolean | null;
    try {
      nextIsFavorite = await toggleFavorite();
    } catch {
      // O hook já exibiu o erro; sem sucesso, nenhum evento é registrado.
      return;
    }
    if (nextIsFavorite === null || !institutionalBusinessDataId) return;
    if (isBusinessOwner) return;
    void AnalyticsService.trackFavorite(
      institutionalBusinessDataId,
      nextIsFavorite,
    );
  };

  const trackShareSuccess = () => {
    if (!institutionalBusinessDataId || isBusinessOwner) return;
    void AnalyticsService.trackShare(institutionalBusinessDataId);
  };

  const handleShare = async () => {
    const shareData = {
      title: snapshotBusiness?.name ?? "Empresa",
      text: snapshotBusiness?.description || `Confira ${snapshotBusiness?.name ?? "esta empresa"}`,
      url: window.location.href,
    };

    if (typeof navigator.share === "function") {
      try {
        await navigator.share(shareData);
        trackShareSuccess();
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
      trackShareSuccess();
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

<<<<<<< ours
<<<<<<< ours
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
=======
  // Falha ao carregar nao e empresa inexistente: erro tem tela e
  // retry proprios, "nao encontrada" so para null provado.
  if (hasSnapshotError) {
    return (
      <div className="min-h-screen bg-territory-canvas flex flex-col items-center justify-center px-4 text-center">
        <Store className="h-16 w-16 text-territory-muted/30 mb-4" />
        <h1 className="text-2xl font-bold text-territory-ink mb-2">
          Não foi possível carregar a empresa
        </h1>
        <p className="text-territory-muted mb-6">
          Houve uma falha ao buscar os dados. Tente novamente.
        </p>
        <Button
          onClick={() => void refetchSnapshot()}
>>>>>>> theirs
          className="bg-territory-sun hover:bg-territory-sun/90 text-territory-ink font-semibold rounded-lg"
        >
          Tentar novamente
        </Button>
<<<<<<< ours
=======
  // Erro de leitura não é empresa inexistente: estado próprio, com retry.
  if (isError) {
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
        <div className="flex-1 flex flex-col items-center justify-center px-4 text-center" role="alert">
          <Store className="h-16 w-16 text-territory-muted/30 mb-4" />
          <h1 className="text-2xl font-bold text-territory-ink mb-2">Não foi possível carregar a empresa</h1>
          <p className="text-territory-muted mb-6">
            Algo falhou ao buscar esta página. Tente novamente.
          </p>
          <Button
            onClick={() => void refetch()}
            className="bg-territory-sun hover:bg-territory-sun/90 text-territory-ink font-semibold rounded-lg"
          >
            Tentar novamente
          </Button>
        </div>
>>>>>>> theirs
=======
>>>>>>> theirs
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

      {hoursState.hasError ? (
        <div
          role="alert"
          className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-territory-ink"
        >
          <span>Não foi possível confirmar o horário de funcionamento agora.</span>
          <Button
            type="button"
            variant="outline"
            onClick={() => setHoursReloadNonce((nonce) => nonce + 1)}
          >
            Tentar novamente
          </Button>
        </div>
      ) : null}

      <TerritoryBusinessDetail
        business={business}
        institutional={institutional}
        products={products}
        productsError={productsError}
        onRetryProducts={() => void refetchProducts()}
        nearbyBusinesses={displayNearbyBusinesses}
<<<<<<< ours
        nearbyError={nearbyError}
        onRetryNearby={() => setNearbyRetry((value) => value + 1)}
=======
        relatedTotal={relatedTotal}
        relatedHasMore={relatedHasMore}
        relatedLoading={relatedLoading}
        relatedError={relatedError}
        onLoadMoreRelated={() => void loadRelatedBusinesses(relatedCursor)}
        onRetryRelated={() =>
          void loadRelatedBusinesses(
            nearbyBusinesses.length > 0 ? relatedCursor : null,
          )
        }
>>>>>>> theirs
        openStatus={openStatus}
        territoryName={territoryName}
        territoryUrl={territoryUrl}
        businessDirectoryUrl={businessDirectoryUrl}
<<<<<<< ours
        isFavorite={isFavorite}
<<<<<<< ours
        favoriteLoading={favoriteLoading}
=======
        isFavorite={isFavorite === true}
>>>>>>> theirs
        isRecommended={isRecommended}
=======
        isRecommended={isRecommended === true}
>>>>>>> theirs
        recommendationLoading={recommendationLoading}
        onToggleFavorite={() => void handleToggleFavorite()}
        onToggleRecommendation={() => void toggleRecommendation()}
        onShare={() => void handleShare()}
        onRoute={handleRoute}
        onContactClick={handleContactClick}
        onMessage={canMessageBusiness ? () => void handleMessage() : undefined}
      />
    </>
  );
}
