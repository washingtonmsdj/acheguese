import { useEffect, useRef, useState, type ComponentType, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Accessibility,
  AlertTriangle,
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
import { getServiceModeById } from "@/core/business/constants/serviceModes";
import {
  getFacilityById,
  getFacilityLabel,
  isFacilitySelected,
  normalizeFacilitySelection,
} from "@/core/business/constants/facilities";
import {
  getPaymentMethodLabel,
  normalizePaymentMethodSelection,
} from "@/core/business/constants/paymentMethods";
import {
  getServiceModeLabel,
  normalizeServiceModeSelection,
} from "@/core/business/constants/serviceModes";
import { getPhysicalBusinessCoordinates } from "@/core/business/utils/physicalBusinessCoordinates";
import { getPublicOpenStatusLabel } from "@/core/business/utils/publicOpenStatus";
import { resolveDetailSectionState } from "@/core/business/utils/detailSectionState";
import { LazyMiniMap } from "@/core/maps/components/LazyMiniMap";
import type { PublicSnapshotInstitutional } from "@/core/business/types/publicSnapshots";
import { SafeLink } from "@/shared/components/security/SafeLink";
import { resolveDetailProductPriceLabel } from "./detailProductPrice";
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
import { formatProvenServiceModes } from "@/modules/business/company/utils/serviceModesLabel";
import { resolvePublicBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
import { resolveRelatedBusinessLocationLabel } from "@/modules/business/company/utils/relatedBusinessMeta";
import { parseCoordinates } from "@/shared/geo/coordinates";

import "./TerritoryBusinessDetail.css";

interface TerritoryBusinessDetailProps {
  business: BusinessExtended;
  institutional: PublicSnapshotInstitutional;
  products: readonly Product[];
  productsLoading?: boolean;
  productsError?: boolean;
  onRetryProducts?: () => void;
  nearbyBusinesses: readonly NearbyBusiness[];
  nearbyError?: boolean;
  onRetryNearby?: () => void;
  openStatus: OpenStatus;
  territoryName: string;
  territoryUrl: string;
  businessDirectoryUrl: string;
  // Tri-estado (294A/300A): null = leitura desconhecida (loading/erro/sem
  // empresa) — o detalhe não afirma "não salvo"/"não recomendado" sem prova.
  isFavorite: boolean | null;
  isRecommended: boolean | null;
  favoriteLoading?: boolean;
  recommendationLoading: boolean;
  onToggleFavorite: () => void;
  onToggleRecommendation: () => void;
  onShare: () => void;
  onRoute?: () => void;
  onMessage?: () => void;
}

function CatalogProductImage({
  imageUrl,
  name,
  PlaceholderIcon,
}: {
  imageUrl: string | null | undefined;
  name: string;
  PlaceholderIcon: ComponentType<{ className?: string }>;
}) {
  // Falha chaveada pela URL: foto morta vira o placeholder de "sem foto";
  // trocar a foto limpa a falha, voltar à URL morta não retenta.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!imageUrl || failedUrl === imageUrl) return <PlaceholderIcon />;
  return (
    <img
      src={imageUrl}
      alt={name}
      loading="lazy"
      onError={() => setFailedUrl(imageUrl)}
    />
  );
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
  productsLoading = false,
  productsError = false,
  onRetryProducts,
  nearbyBusinesses,
  nearbyError = false,
  onRetryNearby,
  openStatus,
  territoryName,
  territoryUrl,
  businessDirectoryUrl,
  isFavorite,
  isRecommended,
  favoriteLoading = false,
  recommendationLoading,
  onToggleFavorite,
  onToggleRecommendation,
  onShare,
  onRoute,
  onMessage,
}: TerritoryBusinessDetailProps) {
  const [activeSection, setActiveSection] = useState<DetailSectionId>(readActiveSection);
  const [photoViewerOpen, setPhotoViewerOpen] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const photoTouchStart = useRef<{ x: number; y: number } | null>(null);

  // The viewer belongs to one Business: navigating to another detail
  // (cached snapshot, no unmount) must not keep it open over the new
  // gallery, and a gallery that shrinks must not invent a counter
  // beyond the photos that exist.
  const [photoViewerOwnerId, setPhotoViewerOwnerId] = useState(business.id);
  if (photoViewerOwnerId !== business.id) {
    setPhotoViewerOwnerId(business.id);
    setPhotoViewerOpen(false);
    setPhotoIndex(0);
  }
  const safePhotoIndex = Math.min(
    photoIndex,
    Math.max(institutional.photos.length - 1, 0),
  );

  const openPhoto = (index: number) => {
    if (institutional.photos.length === 0) return;
    setPhotoIndex(index);
    setPhotoViewerOpen(true);
  };
  const navigatePhoto = (direction: -1 | 1) => {
    const count = institutional.photos.length;
    if (count < 2) return;
    setPhotoIndex((safePhotoIndex + direction + count) % count);
  };
  const category = resolvePublicBusinessCategoryLabel(business.category, business.subcategoria);
  const normalizedCategory = `${business.category || ""} ${business.subcategoria || ""}`.toLowerCase();
  const isFoodBusiness = ["aliment", "gastr", "restaurante", "lanch", "padaria"].some((term) => normalizedCategory.includes(term));
  const CatalogIcon = isFoodBusiness ? Utensils : ShoppingBag;
  const PrimaryContactIcon = isFoodBusiness ? Utensils : MessageCircle;
  const primaryContactLabel = isFoodBusiness ? "Fazer pedido" : "Entrar em contato";
  const cover = business.banner_url || institutional.photos[0];
  const gallery = institutional.photos.slice(0, 3);
  // Só ativo provado aparece como disponível: `active` ausente/nulo é
  // desconhecido, não afirmação de disponibilidade (fail-closed).
  const activeProducts = products.filter((product) => product.active === true);
  const visibleProducts = activeProducts.slice(0, 6);
  const related = nearbyBusinesses.filter((item) => item.id !== business.id).slice(0, 3);
  const phone = institutional.phone || business.phone;
  const whatsapp = institutional.whatsapp || business.whatsapp;
  const address = institutional.addressText || business.business_address || "Endereço não informado";
  const location = institutional.locationText || business.location?.full_name || territoryName;
  const rating = institutional.rating || business.rating || 0;
  const reviewCount = institutional.reviewCount || business.total_reviews || 0;
  // Fatos do perfil só pelo SSOT de cada catálogo: id e rótulo da mesma
  // entrada deduplicam no rótulo canônico, texto declarado é preservado e
  // vazio é ausência — nunca humanize cru ("credito", "CartãO") nem duplicata.
  const paymentMethods = normalizePaymentMethodSelection([
    ...(business.aceita_pix ? ["pix"] : []),
    ...(business.aceita_cartao ? ["Cartão"] : []),
    ...(business.formas_pagamento || []),
  ]).map(getPaymentMethodLabel);
  const facilityLabels = normalizeFacilitySelection(
    business.facilidades || [],
  ).map(getFacilityLabel);
  const tags = [
    category,
    ...(business.especialidades || []).map((item) => humanizeLabel(item.trim())),
    ...facilityLabels,
  ]
    .filter((tag, index, array) =>
      tag !== "" &&
      array.findIndex((value) => value.toLowerCase() === tag.toLowerCase()) === index,
    )
    .slice(0, 6);
  // Acessibilidade só com a facilidade provada do catálogo: substring
  // ("sem acessibilidade", "acesso restrito") não afirma entrada acessível.
  const accessibilityLabel = isFacilitySelected(
    business.facilidades || [],
    "acessibilidade",
  )
    ? getFacilityById("acessibilidade")?.description ?? "Consulte a empresa"
    : "Consulte a empresa";
  const todayHours = openStatus.todayHours || "Horário sob consulta";
  const displayedOpenStatus = openStatus.todayHours ? openStatus.open : null;
  const openStatusLabel = openStatus.unknown
    ? getPublicOpenStatusLabel(openStatus)
    : displayedOpenStatus === true
      ? "Aberto agora"
      : displayedOpenStatus === false
        ? "Fechado agora"
        : "Horário não informado";
  const headerLocation = [business.business_city, business.business_state]
    .filter(Boolean)
    .join(", ") || territoryName.trim() || "Localização não informada";
  const phoneHref = buildTelUrl(phone);
  const whatsappHref = buildWhatsAppUrl(whatsapp);
  const instagramHref = buildInstagramUrl(business.instagram);
  const facebookHref = buildFacebookUrl(business.facebook);
  const websiteHref = buildWebsiteUrl(institutional.website);
  const provenServiceModes = formatProvenServiceModes(business.modos_atendimento);
  const serviceModes =
    provenServiceModes === "Não informadas" ? "Consulte a empresa" : provenServiceModes;
  const shortDescription = business.description?.split(".")[0]?.trim() || "Negócio local";
  const heroDescription = shortDescription.length > 82
    ? `${shortDescription.slice(0, 79).trimEnd()}…`
    : shortDescription;
  const physicalCoordinates = getPhysicalBusinessCoordinates(business);
  const territoryCoordinates = parseCoordinates(
    business.location?.canonical_lat,
    business.location?.canonical_lng,
  );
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
                  <strong><Star /> {rating.toFixed(1)}</strong>
                  <span className="bd-review-count">
                    <span className="bd-review-count-long">({reviewCount} avaliações)</span>
                    <span className="bd-review-count-short">({reviewCount})</span>
                  </span>
                  <button
                    type="button"
                    onClick={onToggleFavorite}
                    aria-pressed={isFavorite ?? undefined}
                    aria-label={isFavorite === null ? "Favorito indisponível no momento; toque para tentar novamente" : undefined}
                    disabled={favoriteLoading}
                  >
                    <Heart className={isFavorite ? "is-filled" : ""} /><span>{isFavorite === null ? "Favorito" : isFavorite ? "Salvo" : "Salvar"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleRecommendation}
                    aria-pressed={isRecommended ?? undefined}
                    aria-label={isRecommended === null ? "Recomendação indisponível no momento; toque para tentar novamente" : undefined}
                    disabled={recommendationLoading}
                  >
                    <ThumbsUp /><span>{isRecommended === null ? "Recomendação" : isRecommended ? "Recomendado" : "Recomendar"}</span>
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
                <div className="bd-fact"><Accessibility /><span><strong>Acessibilidade</strong><small>{accessibilityLabel}</small></span></div>
                <div className="bd-fact"><CreditCard /><span><strong>Formas de pagamento</strong><small>{paymentMethods.slice(0, 4).join(", ") || "Consulte a empresa"}</small></span></div>
                <div className="bd-fact"><PackageCheck /><span><strong>Atendimento</strong><small>{serviceModes}</small></span></div>
              </article>
            </section>

            <section className="bd-card bd-products" id="produtos">
              <SectionTitle icon={CatalogIcon}>Produtos e serviços</SectionTitle>
              {productsError ? (
                <div className="bd-empty" role="alert">
                  <AlertTriangle />
                  <span>
                    <strong>
                      {visibleProducts.length
                        ? "Não foi possível atualizar o catálogo"
                        : "Não foi possível carregar o catálogo"}
                    </strong>
                    <small>
                      {visibleProducts.length
                        ? "Os produtos abaixo podem estar desatualizados."
                        : "Isso não significa que a empresa não tenha produtos ou serviços."}
                    </small>
                    {onRetryProducts ? (
                      <button type="button" onClick={onRetryProducts}>
                        Tentar novamente
                      </button>
                    ) : null}
                  </span>
                </div>
              ) : null}
              {visibleProducts.length ? (
                <>
                  <div className="bd-product-grid">
                    {visibleProducts.map((product) => (
                      <article key={product.id}>
                        <div className="bd-product-image">
                          <CatalogProductImage imageUrl={product.image_url} name={product.name} PlaceholderIcon={CatalogIcon} />
                        </div>
                        <strong>{product.name}</strong>
                        <span>{resolveDetailProductPriceLabel(product)}</span>
                      </article>
                    ))}
                  </div>
                  {activeProducts.length > visibleProducts.length ? (
                    <p className="bd-products-more">
                      Mostrando {visibleProducts.length} de {activeProducts.length} itens do catálogo.
                    </p>
                  ) : null}
                </>
              ) : productsError ? null : productsLoading ? (
                <div className="bd-empty" role="status"><ShoppingBag /><span><strong>Carregando catálogo…</strong><small>Buscando os produtos e serviços desta empresa.</small></span></div>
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
              {reviewCount > 0 ? (
                <div className="bd-review-summary">
                  <div><strong>{rating.toFixed(1)}</strong><span>{Array.from({ length: 5 }).map((_, index) => <Star key={index} className={index < Math.round(rating) ? "is-filled" : ""} />)}</span><small>{reviewCount} avaliações</small></div>
                  <div className="flex flex-col gap-1 text-xs text-territory-muted">
                    <strong className="text-sm text-territory-ink">Nota média da comunidade</strong>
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
                <button className="bd-route-button" type="button" onClick={onRoute}><Navigation /> Como chegar</button>
              ) : null}
            </section>

            {phoneHref || whatsappHref || onMessage ? (
              <section className="bd-card bd-contact-card">
                <SectionTitle icon={Phone}>Contato</SectionTitle>
                {phoneHref ? (
                  <SafeLink className="bd-phone" href={phoneHref}>
                    <Phone /><span><strong>{phone}</strong><small>Toque para ligar</small></span>
                  </SafeLink>
                ) : null}
                {whatsappHref || (phoneHref && onMessage) ? (
                  <div className={`bd-contact-actions ${phoneHref ? "" : "!mt-0"}`}>
                    {whatsappHref ? (
                      <SafeLink href={whatsappHref} target="_blank">
                        <MessageCircle /> WhatsApp
                      </SafeLink>
                    ) : null}
                    {phoneHref && onMessage ? <button type="button" onClick={onMessage}><MessageCircle /> Mensagem</button> : null}
                  </div>
                ) : null}
                {whatsappHref ? (
                  <SafeLink className="bd-order-button" href={whatsappHref} target="_blank">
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

            {resolveDetailSectionState({ itemCount: related.length, hasError: nearbyError }) === "error" ? (
              <section className="bd-card bd-related-card">
                <SectionTitle icon={Store}>Empresas relacionadas</SectionTitle>
                <div className="bd-empty" role="alert"><Store /><span><strong>Não foi possível carregar empresas relacionadas</strong><small>Isso não significa que não haja empresas próximas.</small></span>{onRetryNearby ? <button type="button" onClick={onRetryNearby}>Tentar novamente</button> : null}</div>
              </section>
            ) : related.length > 0 ? (
              <section className="bd-card bd-related-card">
                <SectionTitle icon={Store} action={<Link to={businessDirectoryUrl}>Ver todas <ArrowRight /></Link>}>Empresas relacionadas</SectionTitle>
                <div className="bd-related-grid">
                  {related.map((item) => {
                    const locationLabel = resolveRelatedBusinessLocationLabel(item);
                    const content = (
                      <>
                        <div>{item.imageUrl || item.logoUrl ? <img src={item.imageUrl || item.logoUrl || ""} alt="" /> : <Store />}</div>
                        <strong>{item.name}</strong><small>{resolvePublicBusinessCategoryLabel(item.category)}</small>
                        {locationLabel ? <span>{locationLabel}</span> : null}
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
                src={institutional.photos[safePhotoIndex]}
                alt={`${business.name}, foto ${safePhotoIndex + 1} de ${institutional.photos.length}`}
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
              {safePhotoIndex + 1} / {institutional.photos.length}
            </p>
            {institutional.photos.length > 1 ? (
              <div className="flex max-w-full gap-2 overflow-x-auto pb-1" aria-label="Miniaturas das fotos">
                {institutional.photos.map((photo, index) => (
                  <button
                    key={`${index}-${photo}`}
                    type="button"
                    aria-label={`Ver foto ${index + 1}`}
                    aria-pressed={safePhotoIndex === index}
                    onClick={() => setPhotoIndex(index)}
                    className="h-14 w-14 shrink-0 overflow-hidden rounded-md border-2 p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    style={{ borderColor: safePhotoIndex === index ? "currentColor" : "transparent" }}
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
