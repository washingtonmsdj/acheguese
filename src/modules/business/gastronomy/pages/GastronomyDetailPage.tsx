import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { isLaunchSurfaceEnabled } from "@/app/config/launchScope";
import { usePublicGastronomySnapshot } from "@/modules/business/public/hooks";
import { GastronomyUrlService } from "@/core/verticals/gastronomy/services/GastronomyUrlService";
import { buildGoogleMapsDirectionsUrl } from "@/shared/utils/contactLinks";
import { openSafeExternalUrl } from "@/shared/utils/safeRedirect";

import {
  GastronomyShareDialog,
  MenuItemDetailDrawer,
  ReviewsSection,
  StickyOrderBar,
} from "../components";
import { getCuisineLabel } from "../constants";
import { useFavoritesManager } from "../hooks";
import { useGastronomyOpeningStatus } from "../hooks/useGastronomyOpeningStatus";
import type { MenuItemWithRelations } from "../types";
import { GastronomyBusinessInfoSidebar } from "./GastronomyBusinessInfoSidebar";
import { GastronomyDetailHeroSection } from "./GastronomyDetailHeroSection";
import { GastronomyDetailMenuSection } from "./GastronomyDetailMenuSection";
import { CategoryNav, ServiceBar } from "./GastronomyDetailNavigation";
import { GastronomyDetailSeo } from "./GastronomyDetailSeo";
import {
  GastronomyDetailLoadError,
  GastronomyDetailNotFound,
  GastronomyDetailSkeleton,
} from "./GastronomyDetailStates";
import { menuCategorySectionId } from "./scrollspy";
import { useGastronomyDetailMenu } from "./useGastronomyDetailMenu";

interface GastronomyDetailPageProps {
  routeParams?: {
    state?: string;
    city?: string;
    district?: string;
    slug?: string;
  };
  communityScoped?: boolean;
  canonicalPathOverride?: string;
}

function GastronomyDetailLivePage({
  routeParams,
  communityScoped = false,
  canonicalPathOverride,
}: GastronomyDetailPageProps = {}) {
  const urlParams = useParams();
  const state = routeParams?.state ?? urlParams.state;
  const city = routeParams?.city ?? urlParams.city;
  const territorySlug = routeParams?.district ?? urlParams.district;
  const slug = routeParams?.slug ?? urlParams.slug;
  const navigate = useNavigate();
  const [selectedItem, setSelectedItem] =
    useState<MenuItemWithRelations | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const {
    data: snapshot,
    isError: hasSnapshotError,
    isLoading: isLoadingSnapshot,
    refetch: refetchSnapshot,
  } = usePublicGastronomySnapshot({ state, city, territorySlug, slug });

  const showCoupons = isLaunchSurfaceEnabled("coupons");
  const business = snapshot?.gastronomy.business ?? null;
  const profile =
    snapshot?.gastronomy.profile ?? business?.gastronomy_profile ?? null;
  const menu = snapshot?.gastronomy.menu ?? null;
  const promotions = showCoupons ? snapshot?.gastronomy.promotions ?? [] : [];
  const gastronomyCanonicalUrl =
    snapshot?.seo.canonicalGastronomyUrl ??
    snapshot?.seo.canonical ??
    snapshot?.identity.canonicalBusinessUrl ??
    null;
  const gastronomyHomeUrl = GastronomyUrlService.getHomeUrl();
  const openingStatus = useGastronomyOpeningStatus(business);
  const {
    isFavorited,
    isFavoriteStateError,
    isFavoriteStateLoading,
    refetchFavoriteState,
    toggleFavorite,
  } = useFavoritesManager(business?.business_data_id);

  const menuView = useGastronomyDetailMenu(menu);

  // Chip de categoria: marca ativa e rola até a seção dela no cardápio
  // empilhado (scrollspy mantém a ativa sincronizada na rolagem manual).
  const handleSelectCategory = (categoryId: string) => {
    menuView.setActiveCategory(categoryId);
    // A primeira entrada é a pseudo-categoria "Todas": rola pro topo do
    // cardápio. As demais rolam pra seção da própria categoria.
    const targetId =
      categoryId === menuView.categoriesWithAll[0]?.id
        ? "cardapio"
        : menuCategorySectionId(categoryId);
    const target =
      document.getElementById(targetId) ??
      document.getElementById("cardapio");
    if (!target) return;
    const reduceMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  };

  const handleNavigate = () => {
    const lat = business?.address?.latitude;
    const lng = business?.address?.longitude;
    if (typeof lat === "number" && typeof lng === "number") {
      openSafeExternalUrl(buildGoogleMapsDirectionsUrl(lat, lng), {
        context: "gastronomy-detail-route",
      });
    }
  };

  const handleShare = async () => {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: business?.name,
          url: window.location.href,
        });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }

    setShareOpen(true);
  };

  if (hasSnapshotError) {
    return (
      <GastronomyDetailLoadError
        homeUrl={gastronomyHomeUrl}
        onRetry={() => void refetchSnapshot()}
      />
    );
  }

  if (!business && !isLoadingSnapshot) {
    return <GastronomyDetailNotFound homeUrl={gastronomyHomeUrl} />;
  }

  if (!business || !profile) {
    return <GastronomyDetailSkeleton />;
  }

  return (
    <>
      <GastronomyDetailSeo
        snapshot={snapshot}
        business={business}
        profile={profile}
        menu={menu}
        communityScoped={communityScoped}
        canonicalPathOverride={canonicalPathOverride}
        gastronomyCanonicalUrl={gastronomyCanonicalUrl}
        gastronomyHomeUrl={gastronomyHomeUrl}
      />

      <div className="min-h-screen bg-territory-canvas text-territory-ink">
        <GastronomyDetailHeroSection
          business={business}
          profile={profile}
          openingStatus={openingStatus}
          neighborhoodName={
            business.location?.name ??
            business.location?.full_name ??
            snapshot?.institutional.locationText ??
            "Bairro não informado"
          }
          cuisineLabel={getCuisineLabel(profile.cuisine_type)}
          isFavorited={isFavorited}
          isFavoriteStateError={isFavoriteStateError}
          isFavoriteStateLoading={isFavoriteStateLoading}
          onRetryFavoriteState={() => void refetchFavoriteState()}
          onToggleFavorite={toggleFavorite}
          onShare={handleShare}
          onBack={() => navigate(-1)}
          isLoading={isLoadingSnapshot}
        />

        <ServiceBar profile={profile} />

        {menuView.categoriesWithAll.length > 0 ? (
          <CategoryNav
            categories={menuView.categoriesWithAll}
            activeCategory={menuView.activeCategory}
            onSelect={handleSelectCategory}
            itemCounts={menuView.itemCounts}
          />
        ) : null}

        <main className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 lg:px-8">
          {promotions.length > 0 ? (
            <section className="rounded-2xl border border-territory-border bg-territory-surface p-5 shadow-sm">
              <h2 className="mb-4 font-heading text-lg font-bold text-territory-ink">
                Promoções ativas
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {promotions.map((promo) => (
                  <article
                    key={promo.id}
                    className="rounded-xl border border-territory-success/25 bg-territory-success/10 p-4"
                  >
                    <p className="font-semibold text-territory-success">{promo.title}</p>
                    {promo.description ? (
                      <p className="mt-1 text-sm text-territory-muted">
                        {promo.description}
                      </p>
                    ) : null}
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <GastronomyDetailMenuSection
            view={menuView}
            onSelectItem={setSelectedItem}
            hasMenu={Boolean(menu)}
          />

          <section className="rounded-2xl border border-territory-border bg-territory-surface p-5 shadow-sm">
            <ReviewsSection
              businessProfileId={business.profile_id}
              businessName={business.name}
            />
          </section>

          <section className="space-y-4">
            <div>
              <h2 className="font-heading text-lg font-bold text-territory-ink">
                Sobre o estabelecimento
              </h2>
              <p className="text-sm text-territory-muted">
                Contato, horário de funcionamento e comodidades.
              </p>
            </div>
            <GastronomyBusinessInfoSidebar
              business={business}
              openingStatus={openingStatus}
              onNavigate={handleNavigate}
            />
          </section>
        </main>
      </div>

      <MenuItemDetailDrawer
        business={business}
        item={selectedItem}
        open={!!selectedItem}
        onOpenChange={(open) => {
          if (!open) setSelectedItem(null);
        }}
      />

      <GastronomyShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        businessName={business.name}
        businessDescription={business.description}
        businessUrl={window.location.href}
      />

      <StickyOrderBar business={business} />
    </>
  );
}

export default function GastronomyDetailPage(
  props: GastronomyDetailPageProps = {},
) {
  return <GastronomyDetailLivePage {...props} />;
}
