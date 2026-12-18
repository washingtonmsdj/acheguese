import { useEffect, useRef, useState, type ComponentType, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Accessibility,
  ArrowRight,
  BadgeDollarSign,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CreditCard,
  ExternalLink,
  Facebook,
  Globe2,
  Heart,
  Home,
  Info,
  Instagram,
  MapPin,
  Menu,
  MessageCircle,
  MoreHorizontal,
  Navigation,
  PackageCheck,
  Phone,
  Search,
  Share2,
  ShoppingBag,
  Star,
  Store,
  ThumbsUp,
  Utensils,
} from "lucide-react";
import { AUTH_PATHS } from "@/core/auth/constants/authFlow";
import { getPhysicalBusinessCoordinates } from "@/core/business/utils/physicalBusinessCoordinates";
<<<<<<< ours
<<<<<<< ours
import { getPublicOpenStatusLabel } from "@/core/business/utils/publicOpenStatus";
import { resolveDetailSectionState } from "@/core/business/utils/detailSectionState";
=======
import { publicOpenStatusLabel } from "@/core/business/utils/publicOpenStatus";
>>>>>>> theirs
=======
import {
  formatReviewCountLabel,
  resolvePublicRatingDisplay,
  resolveRelatedRating,
} from "@/core/business/utils/publicRatingDisplay";
>>>>>>> theirs
import { LazyMiniMap } from "@/core/maps/components/LazyMiniMap";
import type { PublicSnapshotInstitutional } from "@/core/business/types/publicSnapshots";
import { SafeLink } from "@/shared/components/security/SafeLink";
import { formatBrl, resolveProductPrice } from "@/shared/utils/currency";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import {
  buildFacebookUrl,
  buildInstagramUrl,
  buildTelUrl,
  buildWebsiteUrl,
  buildWhatsAppUrl,
} from "@/shared/utils/contactLinks";
import type {
  BusinessExtended,
  NearbyBusiness,
  OpenStatus,
  Product,
} from "@/modules/business/company/sections/types";
import { scrollBehavior } from "@/shared/components/motion/reducedMotion";

import "./TerritoryBusinessDetail.css";

/** Cliques de contato que a Central exibe (WhatsApp/telefone/Como chegar). */
export type TerritoryBusinessContactClickType = "phone" | "whatsapp" | "directions";

interface TerritoryBusinessDetailProps {
  business: BusinessExtended;
  institutional: PublicSnapshotInstitutional;
  products: readonly Product[];
  productsError?: boolean;
  onRetryProducts?: () => void;
  nearbyBusinesses: readonly NearbyBusiness[];
<<<<<<< ours
  nearbyError?: boolean;
  onRetryNearby?: () => void;
=======
  /** Onda 282: paginação de relacionadas (total honesto/cursor/erro). */
  relatedTotal?: number | null;
  relatedHasMore?: boolean;
  relatedLoading?: boolean;
  relatedError?: boolean;
  onLoadMoreRelated?: () => void;
  onRetryRelated?: () => void;
>>>>>>> theirs
  openStatus: OpenStatus;
  territoryName: string;
  territoryUrl: string;
  businessDirectoryUrl: string;
  isFavorite: boolean;
  favoriteLoading: boolean;
  isRecommended: boolean;
  recommendationLoading: boolean;
  onToggleFavorite: () => void;
  onToggleRecommendation: () => void;
  onShare: () => void;
  onRoute?: () => void;
  onMessage?: () => void;
  onContactClick?: (type: TerritoryBusinessContactClickType) => void;
}

function BrandMark() {
  return (
    <span className="bd-brand-mark" aria-hidden="true">
      <i /><i /><i /><i />
    </span>
  );
}

function SectionTitle({
  icon: Icon,
  children,
  action,
}: {
  icon: ComponentType<{ className?: string }>;
  children: string;
  action?: ReactNode;
}) {
  return (
    <div className="bd-section-title">
      <div><Icon /><h2>{children}</h2></div>
      {action}
    </div>
  );
}

const formatPrice = formatBrl;

/** SSOT com catálogo/ProductCard: promo 0 conta; promo >= regular ou
 * inválida não eleva nem inventa preço (ausência declarada). */
function productDisplayPriceLabel(product: Product): string {
  const { displayPrice } = resolveProductPrice(
    product.price,
    product.promotional_price,
  );
  return displayPrice !== null ? formatPrice(displayPrice) : "Consulte a empresa";
}

function humanizeLabel(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const DETAIL_SECTION_IDS = ["visao-geral", "produtos", "avaliacoes", "fotos", "localizacao", "informacoes"] as const;
type DetailSectionId = (typeof DETAIL_SECTION_IDS)[number];

function readActiveSection(): DetailSectionId {
  const hash = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return DETAIL_SECTION_IDS.includes(hash as DetailSectionId)
    ? hash as DetailSectionId
    : "visao-geral";
}

export function TerritoryBusinessDetail({
  business,
  institutional,
  products,
  productsError = false,
  onRetryProducts,
  nearbyBusinesses,
<<<<<<< ours
  nearbyError = false,
  onRetryNearby,
=======
  relatedTotal = null,
  relatedHasMore = false,
  relatedLoading = false,
  relatedError = false,
  onLoadMoreRelated,
  onRetryRelated,
>>>>>>> theirs
  openStatus,
  territoryName,
  territoryUrl,
  businessDirectoryUrl,
  isFavorite,
  favoriteLoading,
  isRecommended,
  recommendationLoading,
  onToggleFavorite,
  onToggleRecommendation,
  onShare,
  onRoute,
  onMessage,
  onContactClick,
}: TerritoryBusinessDetailProps) {
  const [activeSection, setActiveSection] = useState<DetailSectionId>(readActiveSection);
  const [photoViewerOpen, setPhotoViewerOpen] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const photoTouchStart = useRef<{ x: number; y: number } | null>(null);

  const openPhoto = (index: number) => {
    if (institutional.photos.length === 0) return;
    setPhotoIndex(index);
    setPhotoViewerOpen(true);
  };
  const navigatePhoto = (direction: -1 | 1) => {
    const count = institutional.photos.length;
    if (count < 2) return;
    setPhotoIndex((current) => (current + direction + count) % count);
  };
  const category = humanizeLabel(business.subcategoria || business.category || "Empresa local");
  const normalizedCategory = `${business.category || ""} ${business.subcategoria || ""}`.toLowerCase();
  const isFoodBusiness = ["aliment", "gastr", "restaurante", "lanch", "padaria"].some((term) => normalizedCategory.includes(term));
  const CatalogIcon = isFoodBusiness ? Utensils : ShoppingBag;
  const PrimaryContactIcon = isFoodBusiness ? Utensils : MessageCircle;
  const primaryContactLabel = isFoodBusiness ? "Fazer pedido" : "Entrar em contato";
  const cover = business.banner_url || institutional.photos[0];
  const gallery = institutional.photos.slice(0, 3);
  const visibleProducts = products.filter((product) => product.active !== false).slice(0, 6);
  const related = nearbyBusinesses.filter((item) => item.id !== business.id);
  const phone = institutional.phone || business.phone;
  const whatsapp = institutional.whatsapp || business.whatsapp;
  const address = institutional.addressText || business.business_address || "Endereço não informado";
  const location = institutional.locationText || business.location?.full_name || territoryName;
  // Nota/contagem só como par provado do snapshot: sem fallback para
  // business.rating/total_reviews (fonte distinta, pode estar stale e
  // contradizer a contagem) e sem "0.0" inventado.
  const ratingDisplay = resolvePublicRatingDisplay(
    institutional.rating,
    institutional.reviewCount,
  );
  const rating = ratingDisplay.rating;
  const reviewCount = ratingDisplay.reviewCount;
  const paymentMethods = [
    ...(business.aceita_pix ? ["PIX"] : []),
    ...(business.aceita_cartao ? ["Cartão"] : []),
    ...(business.formas_pagamento || []),
  ].filter((item, index, array) => array.findIndex((value) => value.toLowerCase() === item.toLowerCase()) === index);
  const tags = [category, ...(business.especialidades || []), ...(business.facilidades || [])]
    .map(humanizeLabel)
    .slice(0, 6);
  const todayHours = openStatus.todayHours || "Horário sob consulta";
<<<<<<< ours
  const displayedOpenStatus = openStatus.todayHours ? openStatus.open : null;
  const openStatusLabel = openStatus.unknown
    ? getPublicOpenStatusLabel(openStatus)
    : displayedOpenStatus === true
      ? "Aberto agora"
      : displayedOpenStatus === false
        ? "Fechado agora"
        : "Horário não informado";
=======
  // Fechado provado vale mesmo sem rótulo de horário; desconhecido nunca
  // vira aberto nem apaga o horário conhecido (onda 295A).
  const displayedOpenStatus = openStatus.open;
  const openStatusLabel = publicOpenStatusLabel(openStatus);
>>>>>>> theirs
  const headerLocation = [business.business_city, business.business_state]
    .filter(Boolean)
    .join(", ") || territoryName.trim() || "Localização não informada";
  const phoneHref = buildTelUrl(phone);
  const whatsappHref = buildWhatsAppUrl(whatsapp);
  const instagramHref = buildInstagramUrl(business.instagram);
  const facebookHref = buildFacebookUrl(business.facebook);
  const websiteHref = buildWebsiteUrl(institutional.website);
  const serviceModes = (business.modos_atendimento || ["Presencial"])
    .map(humanizeLabel)
    .join(", ");
  const shortDescription = business.description?.split(".")[0]?.trim() || "Negócio local";
  const heroDescription = shortDescription.length > 82
    ? `${shortDescription.slice(0, 79).trimEnd()}…`
    : shortDescription;
  const physicalCoordinates = getPhysicalBusinessCoordinates(business);
  const territoryLatitude = business.location?.canonical_lat;
  const territoryLongitude = business.location?.canonical_lng;
  const territoryCoordinates =
    typeof territoryLatitude === "number" && Number.isFinite(territoryLatitude) &&
    typeof territoryLongitude === "number" && Number.isFinite(territoryLongitude)
      ? { latitude: territoryLatitude, longitude: territoryLongitude }
      : null;
  const mapCoordinates = physicalCoordinates || territoryCoordinates;
  const isTerritoryReference = !physicalCoordinates && Boolean(territoryCoordinates);
  const navigateToSection = (event: MouseEvent<HTMLAnchorElement>, sectionId: DetailSectionId) => {
    event.preventDefault();
    document.querySelector<HTMLDetailsElement>(".bd-section-more")?.removeAttribute("open");
    const nextHash = `#${sectionId}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, "", nextHash);
    }
    setActiveSection(sectionId);
    document.getElementById(sectionId)?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  };
  const isSecondarySection = activeSection === "fotos"
    || activeSection === "localizacao"
    || activeSection === "informacoes";

  useEffect(() => {
    const syncActiveSection = () => setActiveSection(readActiveSection());
    window.addEventListener("hashchange", syncActiveSection);
    window.addEventListener("popstate", syncActiveSection);
    return () => {
      window.removeEventListener("hashchange", syncActiveSection);
      window.removeEventListener("popstate", syncActiveSection);
    };
  }, []);

  useEffect(() => {
    const navigation = document.querySelector<HTMLElement>(".bd-section-nav > .bd-container");
    const activeLink = navigation?.querySelector<HTMLElement>(`a[href="#${activeSection}"]`);
    if (!navigation || !activeLink || navigation.scrollWidth <= navigation.clientWidth) return;
    const nextLeft = activeLink.offsetLeft - (navigation.clientWidth - activeLink.offsetWidth) / 2;
    navigation.scrollTo({ left: Math.max(0, nextLeft), behavior: scrollBehavior() });
  }, [activeSection]);

  return (
    <div className="bd-page">
      <header className="bd-header">
        <div className="bd-container bd-header-inner">
          <Link className="bd-brand" to="/" aria-label="Achegue-se — início">
            <BrandMark /><strong>achegue-se</strong>
          </Link>
          <nav className="bd-main-nav" aria-label="Navegação principal">
            <Link to={`${territoryUrl}/perto-de-mim`}>Por perto</Link>
            <Link to="/como-funciona">Como funciona</Link>
            <Link to={businessDirectoryUrl}>Para negócios</Link>
          </nav>
          <Link className="bd-global-search" to={`${territoryUrl}/busca`}>
            <Search /><span>Buscar empresas, serviços, lugares...</span>
          </Link>
          <Link className="bd-location" to={territoryUrl}>
            <MapPin /><span>{headerLocation}</span><ChevronDown />
          </Link>
          <Link className="bd-login" to={AUTH_PATHS.login}>Entrar <ArrowRight /></Link>
          <details className="bd-mobile-menu">
            <summary aria-label="Abrir menu"><Menu /><span>Menu</span></summary>
            <nav>
              <Link to={territoryUrl}>Território</Link>
              <Link to={businessDirectoryUrl}>Empresas</Link>
              <Link to="/como-funciona">Como funciona</Link>
            </nav>
          </details>
        </div>
      </header>

      <main id="bd-content" tabIndex={-1} data-skip-target>
        <section className={`bd-hero ${institutional.photos.length > 0 ? "has-gallery" : ""}`}>
          {cover ? <img className="bd-hero-cover" src={cover} alt="" /> : <div className="bd-hero-cover bd-hero-fallback" aria-hidden="true" />}
          <div className="bd-hero-overlay" aria-hidden="true" />
          <div className="bd-container bd-hero-inner">
            <p className="bd-breadcrumb">
              <Home /><Link to={territoryUrl}>{territoryName}</Link><span>›</span>
              <Link to={businessDirectoryUrl}>Empresas</Link><span>›</span><b>{business.name}</b>
            </p>

            <div className="bd-business-intro">
              <div className="bd-logo-card">
                {business.logo_url ? <img src={business.logo_url} alt={`Logo de ${business.name}`} /> : <Store />}
                <span className={displayedOpenStatus === false ? "is-closed" : ""}>
                  {openStatusLabel}
                </span>
              </div>
              <div className="bd-title-block min-w-0">
                <span className={`bd-mobile-status ${displayedOpenStatus === false ? "is-closed" : ""}`}>{openStatusLabel}</span>
                <h1 className="break-words">{business.name}</h1>
                <p>{category} <i>•</i> {heroDescription}</p>
                <div className="bd-rating-row">
                  {rating !== null ? (
                    <strong><Star /> {rating.toFixed(1)}</strong>
                  ) : null}
                  <span className="bd-review-count">
                    {ratingDisplay.hasReviews ? (
                      <>
                        <span className="bd-review-count-long">({formatReviewCountLabel(reviewCount)})</span>
                        <span className="bd-review-count-short">({reviewCount})</span>
                      </>
                    ) : (
                      <span>Sem avaliações</span>
                    )}
                  </span>
                  <button type="button" onClick={onToggleFavorite} aria-pressed={isFavorite} disabled={favoriteLoading}>
                    <Heart className={isFavorite ? "is-filled" : ""} /><span>{isFavorite ? "Salvo" : "Salvar"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleRecommendation}
                    aria-pressed={isRecommended}
                    disabled={recommendationLoading}
                  >
                    <ThumbsUp /><span>{isRecommended ? "Recomendado" : "Recomendar"}</span>
                  </button>
                  <button className="bd-share-button" type="button" onClick={onShare} aria-label="Compartilhar empresa"><Share2 /><span>Compartilhar</span></button>
                </div>
              </div>
            </div>

            {institutional.photos.length > 0 ? (
              <div className="bd-gallery-preview" aria-label="Fotos da empresa">
                {gallery.map((photo, index) => <img key={photo} src={photo} alt={`${business.name}, foto ${index + 1}`} />)}
                <a href="#fotos" className="bd-more-photos"><Camera /><span>{institutional.photos.length} fotos</span></a>
              </div>
            ) : null}
          </div>
        </section>

        <nav className="bd-section-nav" aria-label="Seções da empresa">
          <div className="bd-container">
            <a className={activeSection === "visao-geral" ? "is-active" : undefined} aria-current={activeSection === "visao-geral" ? "page" : undefined} href="#visao-geral" onClick={(event) => navigateToSection(event, "visao-geral")}><Home /> Visão geral</a>
            <a className={activeSection === "produtos" ? "is-active" : undefined} aria-current={activeSection === "produtos" ? "page" : undefined} href="#produtos" onClick={(event) => navigateToSection(event, "produtos")}><ShoppingBag /><span className="bd-nav-label-long">Produtos e serviços</span><span className="bd-nav-label-short">Produtos</span></a>
            <a className={activeSection === "avaliacoes" ? "is-active" : undefined} aria-current={activeSection === "avaliacoes" ? "page" : undefined} href="#avaliacoes" onClick={(event) => navigateToSection(event, "avaliacoes")}><Star /> Avaliações</a>
            {institutional.photos.length > 0 ? <a className={`bd-section-secondary ${activeSection === "fotos" ? "is-active" : ""}`.trim()} aria-current={activeSection === "fotos" ? "page" : undefined} href="#fotos" onClick={(event) => navigateToSection(event, "fotos")}><Camera /> Fotos</a> : null}
            <a className={`bd-section-secondary ${activeSection === "localizacao" ? "is-active" : ""}`.trim()} aria-current={activeSection === "localizacao" ? "page" : undefined} href="#localizacao" onClick={(event) => navigateToSection(event, "localizacao")}><MapPin /> Localização</a>
            <a className={`bd-section-secondary ${activeSection === "informacoes" ? "is-active" : ""}`.trim()} aria-current={activeSection === "informacoes" ? "page" : undefined} href="#informacoes" onClick={(event) => navigateToSection(event, "informacoes")}><Info /> Informações</a>
            <details className={`bd-section-more ${isSecondarySection ? "is-active" : ""}`.trim()}>
              <summary aria-label="Abrir mais seções"><MoreHorizontal /><span>Mais</span><ChevronDown className="bd-more-chevron" /></summary>
              <nav aria-label="Mais seções da empresa">
                {institutional.photos.length > 0 ? <a className={activeSection === "fotos" ? "is-active" : undefined} aria-current={activeSection === "fotos" ? "page" : undefined} href="#fotos" onClick={(event) => navigateToSection(event, "fotos")}><Camera /> Fotos</a> : null}
                <a className={activeSection === "localizacao" ? "is-active" : undefined} aria-current={activeSection === "localizacao" ? "page" : undefined} href="#localizacao" onClick={(event) => navigateToSection(event, "localizacao")}><MapPin /> Localização</a>
                <a className={activeSection === "informacoes" ? "is-active" : undefined} aria-current={activeSection === "informacoes" ? "page" : undefined} href="#informacoes" onClick={(event) => navigateToSection(event, "informacoes")}><Info /> Informações</a>
              </nav>
            </details>
          </div>
        </nav>

        <div className="bd-container bd-content-grid">
          <div className="bd-primary-column">
            <section className="bd-overview-grid" id="visao-geral">
              <article className="bd-card bd-about-card">
                <SectionTitle icon={Store}>Sobre</SectionTitle>
                <p>{business.description || `${business.name} faz parte da rede de negócios locais de ${territoryName}.`}</p>
                <div className="bd-tags">{tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
              </article>

              <article className="bd-card bd-facts-card" id="informacoes">
                <div className="bd-fact"><Clock3 /><span><strong>{openStatus.unknown ? "Status não confirmado" : displayedOpenStatus === true ? "Aberto agora" : displayedOpenStatus === false ? "Fechado agora" : "Funcionamento"}</strong><small>{todayHours}</small></span></div>
                <div className="bd-fact"><BadgeDollarSign /><span><strong>Faixa de preço</strong><small>{business.price_band_label || "Consulte a empresa"}</small></span></div>
                <div className="bd-fact"><Accessibility /><span><strong>Acessibilidade</strong><small>{business.facilidades?.some((item) => item.toLowerCase().includes("acess")) ? "Entrada acessível" : "Consulte a empresa"}</small></span></div>
                <div className="bd-fact"><CreditCard /><span><strong>Formas de pagamento</strong><small>{paymentMethods.slice(0, 4).map(humanizeLabel).join(", ") || "Consulte a empresa"}</small></span></div>
                <div className="bd-fact"><PackageCheck /><span><strong>Atendimento</strong><small>{serviceModes}</small></span></div>
              </article>
            </section>

            <section className="bd-card bd-products" id="produtos">
              <SectionTitle icon={CatalogIcon}>Produtos e serviços</SectionTitle>
<<<<<<< ours
              {resolveDetailSectionState({ itemCount: visibleProducts.length, hasError: productsError }) === "error" ? (
                <div className="bd-empty" role="alert"><ShoppingBag /><span><strong>Não foi possível carregar o catálogo</strong><small>Isso não significa que a empresa não tenha produtos e serviços.</small></span>{onRetryProducts ? <button type="button" onClick={onRetryProducts}>Tentar novamente</button> : null}</div>
=======
              {productsError && visibleProducts.length === 0 ? (
                <div className="bd-empty" role="alert"><ShoppingBag /><span><strong>Não foi possível carregar o catálogo</strong><small>Isso não significa que a empresa não tenha itens. Tente novamente.</small>{onRetryProducts ? <button type="button" onClick={onRetryProducts}>Tentar novamente</button> : null}</span></div>
>>>>>>> theirs
              ) : visibleProducts.length ? (
                <div className="bd-product-grid">
                  {visibleProducts.map((product) => (
                    <article key={product.id}>
                      <div className="bd-product-image">
                        {product.image_url ? <img src={product.image_url} alt={product.name} /> : <CatalogIcon />}
                      </div>
                      <strong>{product.name}</strong>
<<<<<<< ours
                      {product.description?.trim() ? <p className="bd-product-description">{product.description.trim()}</p> : null}
                      <span>{formatPrice(product.promotional_price ?? product.price)}</span>
=======
                      <span>{productDisplayPriceLabel(product)}</span>
>>>>>>> theirs
                    </article>
                  ))}
                </div>
              ) : (
                <div className="bd-empty"><ShoppingBag /><span><strong>Catálogo em atualização</strong><small>Entre em contato para conhecer os produtos e serviços.</small></span></div>
              )}
            </section>

            {institutional.photos.length > 0 ? (
              <section className="bd-card bd-photo-section" id="fotos">
                <SectionTitle
                  icon={Camera}
                  action={
                    <button type="button" onClick={() => openPhoto(0)}>
                      Ver todas as {institutional.photos.length} fotos
                    </button>
                  }
                >
                  Fotos
                </SectionTitle>
                <div>
                  {institutional.photos.slice(0, 4).map((photo, index) => (
                    <button
                      key={`${index}-${photo}`}
                      type="button"
                      onClick={() => openPhoto(index)}
                      className="group block w-full overflow-hidden rounded-lg border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      aria-label={`Ampliar foto ${index + 1} de ${institutional.photos.length}`}
                    >
                      <img
                        src={photo}
                        alt={`${business.name}, foto ${index + 1}`}
                        loading="lazy"
                        decoding="async"
                        className="transition-transform duration-200 group-hover:scale-105"
                      />
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="bd-card bd-reviews" id="avaliacoes">
              <SectionTitle icon={Star}>Avaliações</SectionTitle>
              {ratingDisplay.hasReviews ? (
                <div className="bd-review-summary">
                  <div>
                    {rating !== null ? (
                      <>
                        <strong>{rating.toFixed(1)}</strong>
                        <span>{Array.from({ length: 5 }).map((_, index) => <Star key={index} className={index < Math.round(rating) ? "is-filled" : ""} />)}</span>
                      </>
                    ) : null}
                    <small>{formatReviewCountLabel(reviewCount)}</small>
                  </div>
                  <div className="flex flex-col gap-1 text-xs text-territory-muted">
                    <strong className="text-sm text-territory-ink">{rating !== null ? "Nota média da comunidade" : "Avaliações da comunidade"}</strong>
                    <span>Calculada a partir de {reviewCount} {reviewCount === 1 ? "avaliação publicada" : "avaliações publicadas"}.</span>
                  </div>
                  <p>As avaliações ajudam moradores e visitantes a descobrirem os melhores negócios do território.</p>
                </div>
              ) : (
                <div className="bd-empty"><Star /><span><strong>Ainda não há avaliações</strong><small>Se você conhece este lugar, compartilhe sua experiência.</small></span></div>
              )}
            </section>
          </div>

          <aside className="bd-side-column">
            <section className="bd-card bd-location-card" id="localizacao">
              <SectionTitle icon={MapPin} action={<Link to={`${territoryUrl}/mapa`}>Ver no mapa <ExternalLink /></Link>}>Localização</SectionTitle>
              <Link className="bd-map-preview" to={`${territoryUrl}/mapa`} aria-label="Abrir mapa do território">
                {mapCoordinates ? (
                  <>
                    <LazyMiniMap
                      latitude={mapCoordinates.latitude}
                      longitude={mapCoordinates.longitude}
                      title={physicalCoordinates ? business.name : territoryName}
                      description={physicalCoordinates ? address : "Referência central do território"}
                      zoom={physicalCoordinates ? 16 : 14}
                      height="100%"
                      className="h-full w-full"
                      markerColor={physicalCoordinates ? "hsl(var(--territory-error))" : "hsl(var(--territory-brand))"}
                      showControls={false}
                      interactive={false}
                      fallbackClassName="bg-territory-raised"
                    />
                    <span className={`bd-map-context ${isTerritoryReference ? "is-territory" : ""}`}>
                      {isTerritoryReference ? "Referência do território" : "Localização da empresa"}
                    </span>
                  </>
                ) : (
                  <span className="bd-map-unavailable"><MapPin /><strong>Coordenadas ainda não informadas</strong></span>
                )}
              </Link>
              <div className="bd-address"><MapPin /><span><strong>{address}</strong><small>{location}</small></span></div>
              {onRoute ? (
                <button className="bd-route-button" type="button" onClick={() => { onContactClick?.("directions"); onRoute(); }}><Navigation /> Como chegar</button>
              ) : null}
            </section>

            {phoneHref || whatsappHref || onMessage ? (
              <section className="bd-card bd-contact-card">
                <SectionTitle icon={Phone}>Contato</SectionTitle>
                {phoneHref ? (
                  <SafeLink className="bd-phone" href={phoneHref} onClick={() => onContactClick?.("phone")}>
                    <Phone /><span><strong>{phone}</strong><small>Toque para ligar</small></span>
                  </SafeLink>
                ) : null}
                {whatsappHref || (phoneHref && onMessage) ? (
                  <div className={`bd-contact-actions ${phoneHref ? "" : "!mt-0"}`}>
                    {whatsappHref ? (
                      <SafeLink href={whatsappHref} target="_blank" onClick={() => onContactClick?.("whatsapp")}>
                        <MessageCircle /> WhatsApp
                      </SafeLink>
                    ) : null}
                    {phoneHref && onMessage ? <button type="button" onClick={onMessage}><MessageCircle /> Mensagem</button> : null}
                  </div>
                ) : null}
                {whatsappHref ? (
                  <SafeLink className="bd-order-button" href={whatsappHref} target="_blank" onClick={() => onContactClick?.("whatsapp")}>
                    <PrimaryContactIcon /> {primaryContactLabel} <ArrowRight />
                  </SafeLink>
                ) : onMessage ? (
                  <button className="bd-order-button" type="button" onClick={onMessage}>
                    <PrimaryContactIcon /> {primaryContactLabel} <ArrowRight />
                  </button>
                ) : null}
              </section>
            ) : null}

            {instagramHref || facebookHref || websiteHref ? (
              <section className="bd-card bd-social-card">
                <SectionTitle icon={Globe2}>Redes e site</SectionTitle>
                <div>
                  {instagramHref ? <SafeLink href={instagramHref} target="_blank" aria-label="Instagram"><Instagram /></SafeLink> : null}
                  {facebookHref ? <SafeLink href={facebookHref} target="_blank" aria-label="Facebook"><Facebook /></SafeLink> : null}
                  {websiteHref ? <SafeLink href={websiteHref} target="_blank" aria-label="Site"><ExternalLink /></SafeLink> : null}
                </div>
              </section>
            ) : null}

<<<<<<< ours
            {resolveDetailSectionState({ itemCount: related.length, hasError: nearbyError }) === "error" ? (
              <section className="bd-card bd-related-card">
                <SectionTitle icon={Store}>Empresas relacionadas</SectionTitle>
                <div className="bd-empty" role="alert"><Store /><span><strong>Não foi possível carregar empresas relacionadas</strong><small>Isso não significa que não haja empresas próximas.</small></span>{onRetryNearby ? <button type="button" onClick={onRetryNearby}>Tentar novamente</button> : null}</div>
              </section>
            ) : related.length > 0 ? (
=======
            {related.length > 0 || relatedError ? (
>>>>>>> theirs
              <section className="bd-card bd-related-card">
                <SectionTitle icon={Store} action={<Link to={businessDirectoryUrl}>Ver todas <ArrowRight /></Link>}>Empresas relacionadas</SectionTitle>
<<<<<<< ours
                {relatedTotal !== null && relatedTotal > 0 ? (
                  <p className="bd-related-total">
                    Mostrando {related.length} de {relatedTotal}
                  </p>
                ) : null}
                {related.length === 0 && relatedError ? (
                  <div role="alert" className="bd-related-error">
                    <p>Não foi possível carregar as empresas relacionadas.</p>
                    {onRetryRelated ? (
                      <button type="button" onClick={onRetryRelated}>
                        Tentar novamente
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <div className="bd-related-grid">
                    {related.map((item) => {
                      const content = (
                        <>
                          <div>{item.imageUrl || item.logoUrl ? <img src={item.imageUrl || item.logoUrl || ""} alt="" /> : <Store />}</div>
                          <strong>{item.name}</strong><small>{item.category}</small><span>{item.distance || item.locationLabel || territoryName} · <b>★ {item.rating.toFixed(1)}</b></span>
                        </>
                      );
                      // Sem URL canônica, o relacionado não vira link para o
                      // diretório: continua visível, sem destino fingido.
                      return item.canonicalUrl ? (
                        <Link to={item.canonicalUrl} key={item.id}>{content}</Link>
                      ) : (
                        <article className="bd-related-item" key={item.id}>{content}</article>
                      );
                    })}
                  </div>
                )}
                {related.length > 0 && relatedError ? (
                  <p role="alert" className="bd-related-error">
                    Não foi possível carregar mais empresas.{" "}
                    {onRetryRelated ? (
                      <button type="button" onClick={onRetryRelated}>
                        Tentar novamente
                      </button>
                    ) : null}
                  </p>
                ) : null}
                {relatedHasMore && onLoadMoreRelated ? (
                  <button
                    type="button"
                    className="bd-related-more"
                    disabled={relatedLoading}
                    onClick={onLoadMoreRelated}
                  >
                    {relatedLoading
                      ? "Carregando…"
                      : relatedTotal !== null
                        ? `Carregar mais (${relatedTotal - related.length} restantes)`
                        : "Carregar mais"}
                  </button>
                ) : null}
=======
                <div className="bd-related-grid">
                  {related.map((item) => {
                    const relatedRating = resolveRelatedRating(item.rating);
                    const content = (
                      <>
                        <div>{item.imageUrl || item.logoUrl ? <img src={item.imageUrl || item.logoUrl || ""} alt="" /> : <Store />}</div>
                        <strong>{item.name}</strong><small>{item.category}</small><span>{item.distance || item.locationLabel || territoryName}{relatedRating !== null ? <> · <b>★ {relatedRating.toFixed(1)}</b></> : null}</span>
                      </>
                    );
                    // Sem URL canônica, o relacionado não vira link para o
                    // diretório: continua visível, sem destino fingido.
                    return item.canonicalUrl ? (
                      <Link to={item.canonicalUrl} key={item.id}>{content}</Link>
                    ) : (
                      <article className="bd-related-item" key={item.id}>{content}</article>
                    );
                  })}
                </div>
>>>>>>> theirs
              </section>
            ) : null}
          </aside>
        </div>
      </main>
      {institutional.photos.length > 0 ? (
        <Dialog open={photoViewerOpen} onOpenChange={setPhotoViewerOpen}>
          <DialogContent
            data-testid="business-photo-dialog"
            className="w-[min(96vw,1100px)] max-w-none max-h-[96dvh] gap-3 border-0 bg-background p-3 sm:p-5"
            onKeyDown={(event) => {
              if (event.key === "ArrowRight") {
                event.preventDefault();
                navigatePhoto(1);
              } else if (event.key === "ArrowLeft") {
                event.preventDefault();
                navigatePhoto(-1);
              }
            }}
          >
            <DialogTitle className="pr-12 text-base">
              Fotos de {business.name}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Use as setas do teclado, os botões ou deslize no celular para navegar.
            </DialogDescription>
            <div className="relative flex min-h-0 items-center justify-center">
              <img
                src={institutional.photos[photoIndex] ?? institutional.photos[0]}
                alt={`${business.name}, foto ${photoIndex + 1} de ${institutional.photos.length}`}
                className="block h-auto max-h-[calc(96dvh-13rem)] max-w-full rounded-md object-contain touch-pan-y"
                onTouchStart={(event) => {
                  const touch = event.changedTouches[0];
                  photoTouchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
                }}
                onTouchEnd={(event) => {
                  const startTouch = photoTouchStart.current;
                  photoTouchStart.current = null;
                  const endTouch = event.changedTouches[0];
                  if (!startTouch || !endTouch) return;
                  const deltaX = endTouch.clientX - startTouch.x;
                  const deltaY = endTouch.clientY - startTouch.y;
                  if (Math.abs(deltaX) < 45 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
                  navigatePhoto(deltaX < 0 ? 1 : -1);
                }}
                onTouchCancel={() => {
                  photoTouchStart.current = null;
                }}
              />
              {institutional.photos.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-label="Foto anterior"
                    data-testid="business-photo-previous"
                    onClick={() => navigatePhoto(-1)}
                    className="absolute left-0 top-1/2 -translate-y-1/2 rounded-full bg-background/90 p-2 shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:left-2"
                  >
                    <ChevronLeft aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Próxima foto"
                    data-testid="business-photo-next"
                    onClick={() => navigatePhoto(1)}
                    className="absolute right-0 top-1/2 -translate-y-1/2 rounded-full bg-background/90 p-2 shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:right-2"
                  >
                    <ChevronRight aria-hidden="true" />
                  </button>
                </>
              ) : null}
            </div>
            <p
              className="text-center text-sm font-medium text-foreground"
              aria-live="polite"
              data-testid="business-photo-counter"
            >
              {photoIndex + 1} / {institutional.photos.length}
            </p>
            {institutional.photos.length > 1 ? (
              <div className="flex max-w-full gap-2 overflow-x-auto pb-1" aria-label="Miniaturas das fotos">
                {institutional.photos.map((photo, index) => (
                  <button
                    key={`${index}-${photo}`}
                    type="button"
                    aria-label={`Ver foto ${index + 1}`}
                    aria-pressed={photoIndex === index}
                    onClick={() => setPhotoIndex(index)}
                    className="h-14 w-14 shrink-0 overflow-hidden rounded-md border-2 p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    style={{ borderColor: photoIndex === index ? "currentColor" : "transparent" }}
                  >
                    <img src={photo} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            ) : null}
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
