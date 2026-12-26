import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  BadgeCheck,
  Camera,
  Facebook,
  Globe2,
  Heart,
  Instagram,
  LogIn,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Search,
  Share2,
  Star,
  ThumbsUp,
} from "lucide-react";

import { AUTH_PATHS, buildLoginPath } from "@/core/auth/constants/authFlow";
import { BusinessTile } from "@/core/business/components/BusinessTile";
import {
  getFacilityLabel,
  normalizeFacilitySelection,
} from "@/core/business/constants/facilities";
import {
  getPaymentMethodLabel,
  normalizePaymentMethodSelection,
} from "@/core/business/constants/paymentMethods";
import {
  getServiceModeById,
  getServiceModeLabel,
} from "@/core/business/constants/serviceModes";
import type { PublicSnapshotInstitutional } from "@/core/business/types/publicSnapshots";
import { resolveDetailSectionState } from "@/core/business/utils/detailSectionState";
import { getPhysicalBusinessCoordinates } from "@/core/business/utils/physicalBusinessCoordinates";
import { getPublicOpenStatusLabel } from "@/core/business/utils/publicOpenStatus";
import { LazyMiniMap } from "@/core/maps/components/LazyMiniMap";
import { ACCOUNT_PATHS } from "@/core/routing/config/account";
import { BusinessPhotoViewer } from "@/modules/business/company/components/BusinessPhotoViewer";
import { BusinessWeekHours } from "@/modules/business/company/components/BusinessWeekHours";
import type {
  BusinessExtended,
  NearbyBusiness,
  OpenStatus,
  Product,
} from "@/modules/business/company/sections/types";
import { AccessibilityTrigger } from "@/shared/components/accessibility/AccessibilityTrigger";
import { AchegueMark } from "@/shared/components/branding/AchegueMark";
import { scrollBehavior } from "@/shared/components/motion/reducedMotion";
import { SafeLink } from "@/shared/components/security/SafeLink";
import { resolveRelatedBusinessLocationLabel } from "@/modules/business/company/utils/relatedBusinessMeta";
import { resolvePublicBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
import { getBusinessCategorySubject } from "@/shared/taxonomy/businessCategoryIdentity";
import { parseCoordinates } from "@/shared/geo/coordinates";
import {
  buildFacebookUrl,
  buildInstagramUrl,
  buildTelUrl,
  buildWebsiteUrl,
  buildWhatsAppUrl,
} from "@/shared/utils/contactLinks";
import { formatBrl, resolveProductPrice } from "@/shared/utils/currency";
import { resolveDetailProductPriceLabel } from "./detailProductPrice";

import "@/core/community-feed/styles/communityIdentity.css";
import "./TerritoryBusinessDetail.css";

interface TerritoryBusinessDetailProps {
  /** Convite para o dono assumir, quando a empresa ainda não tem responsável. */
  ownershipSection?: ReactNode;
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
  isAuthenticated: boolean;
  /** O contato chega depois da página: enquanto isso o botão espera. */
  contactLoading?: boolean;
  // null = leitura desconhecida: a página não afirma "não salvo" nem
  // "não recomendado" sem prova.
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

const SECTIONS = [
  { id: "visao-geral", label: "Sobre" },
  { id: "produtos", label: "Produtos" },
  { id: "fotos", label: "Fotos" },
  { id: "informacoes", label: "Horários" },
  { id: "localizacao", label: "Onde fica" },
  { id: "avaliacoes", label: "Recomendações" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const isSectionId = (value: string): value is SectionId =>
  SECTIONS.some((section) => section.id === value);

function readActiveSection(): SectionId {
  const hash = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return isSectionId(hash) ? hash : "visao-geral";
}

const formatScore = (value: number) => value.toFixed(1).replace(".", ",");
const sentenceCase = (value: string) =>
  value.charAt(0).toLocaleUpperCase("pt-BR") + value.slice(1);
const uniqueLabels = (values: readonly string[]) => {
  const seen = new Set<string>();
  return values.flatMap((value) => {
    const label = sentenceCase(value.trim());
    const key = label.toLocaleLowerCase("pt-BR");
    if (!label || seen.has(key)) return [];
    seen.add(key);
    return [label];
  });
};

function LoadError({
  title,
  detail,
  onRetry,
}: {
  title: string;
  detail: string;
  onRetry?: () => void;
}) {
  return (
    <div className="bd-error" role="alert">
      <strong>{title}</strong>
      <span>{detail}</span>
      {onRetry ? (
        <button type="button" onClick={onRetry}>Tentar novamente</button>
      ) : null}
    </div>
  );
}

/** Foto que não abre some da linha, em vez de deixar o ícone quebrado. */
function ProductPhoto({ url }: { url: string | null | undefined }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!url || failedUrl === url) return null;
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailedUrl(url)}
    />
  );
}

function InfoList({ title, items }: { title: string; items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="bd-info">
      <h3>{title}</h3>
      <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </div>
  );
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
  isAuthenticated,
  contactLoading = false,
  isFavorite,
  isRecommended,
  favoriteLoading = false,
  recommendationLoading,
  onToggleFavorite,
  onToggleRecommendation,
  onShare,
  onRoute,
  onMessage,
  ownershipSection,
}: TerritoryBusinessDetailProps) {
  const [activeSection, setActiveSection] = useState<SectionId>(readActiveSection);
  const [photoViewerOpen, setPhotoViewerOpen] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);

  const photos = institutional.photos;
  // O visualizador é de uma empresa só: ir para outra (sem desmontar) fecha,
  // e galeria que encolhe não inventa uma foto além das que existem.
  const [photoViewerOwnerId, setPhotoViewerOwnerId] = useState(business.id);
  if (photoViewerOwnerId !== business.id) {
    setPhotoViewerOwnerId(business.id);
    setPhotoViewerOpen(false);
    setPhotoIndex(0);
  }
  const safePhotoIndex = Math.min(photoIndex, Math.max(photos.length - 1, 0));
  const openPhoto = (index: number) => {
    setPhotoIndex(index);
    setPhotoViewerOpen(true);
  };

  const categoryLabel = resolvePublicBusinessCategoryLabel(
    business.category,
    business.subcategoria,
  );
  const isFoodBusiness = business.category === "restaurante";
  const primaryContactLabel = isFoodBusiness ? "Fazer pedido" : "Chamar no WhatsApp";
  const cover = business.banner_url || photos[0];
  // Só o ativo provado aparece: `active` ausente é desconhecido.
  const activeProducts = products.filter((product) => product.active === true);
  const visibleProducts = activeProducts.slice(0, 12);
  const related = nearbyBusinesses.filter((item) => item.id !== business.id).slice(0, 4);
  const neighborhood = business.location?.name || territoryName;

  const phone = institutional.phone || business.phone;
  const whatsapp = institutional.whatsapp || business.whatsapp;
  const phoneHref = buildTelUrl(phone);
  const whatsappHref = buildWhatsAppUrl(whatsapp);
  const instagramHref = buildInstagramUrl(business.instagram);
  const facebookHref = buildFacebookUrl(business.facebook);
  const websiteHref = buildWebsiteUrl(institutional.website);
  // Contato só chega para quem tem conta: sem sessão, a página diz isso em
  // vez de parecer que a empresa não atende.
  const contactNeedsLogin = !isAuthenticated && !phoneHref && !whatsappHref;
  const loginHref = buildLoginPath(
    typeof window === "undefined"
      ? businessDirectoryUrl
      : `${window.location.pathname}${window.location.search}`,
  );

  const rating = institutional.rating || business.rating || 0;
  const reviewCount = institutional.reviewCount || business.total_reviews || 0;
  const hasReviews = reviewCount > 0 && rating > 0;
  const recommendations = business.recommendations_count ?? 0;

  const payments = uniqueLabels(
    normalizePaymentMethodSelection([
      ...(business.aceita_pix ? ["pix"] : []),
      ...(business.aceita_cartao ? ["Cartão"] : []),
      ...(business.formas_pagamento ?? []),
    ]).map(getPaymentMethodLabel),
  );
  // Só modo de atendimento do catálogo: texto desconhecido não vira promessa.
  const serviceModes = uniqueLabels(
    (business.modos_atendimento ?? [])
      .filter((mode) => Boolean(getServiceModeById(mode)))
      .map(getServiceModeLabel),
  );
  const facilities = uniqueLabels(
    normalizeFacilitySelection(business.facilidades ?? []).map(getFacilityLabel),
  );
  const specialties = uniqueLabels(business.especialidades ?? []).filter(
    (item) => item !== categoryLabel,
  );
  const openingHours = institutional.openingHours;
  const hasHours = Boolean(openingHours && Object.keys(openingHours).length > 0);

  const displayedOpen = openStatus.todayHours && !openStatus.unknown ? openStatus.open : null;
  const statusTone = displayedOpen === true ? "open" : displayedOpen === false ? "closed" : null;

  const physicalCoordinates = getPhysicalBusinessCoordinates(business);
  const territoryCoordinates = parseCoordinates(
    business.location?.canonical_lat,
    business.location?.canonical_lng,
  );
  const mapCoordinates = physicalCoordinates || territoryCoordinates;
  const address = institutional.addressText || business.business_address || null;
  const mapHref = physicalCoordinates
    ? `${territoryUrl}/mapa?${new URLSearchParams({
        lat: String(physicalCoordinates.latitude),
        lng: String(physicalCoordinates.longitude),
        name: business.name,
      })}`
    : `${territoryUrl}/mapa`;

  const relatedState = resolveDetailSectionState({
    itemCount: related.length,
    hasError: nearbyError,
  });
  const showProducts = productsError || productsLoading || visibleProducts.length > 0;
  const showInfo = hasHours || Boolean(openStatus.todayHours) || payments.length > 0
    || serviceModes.length > 0 || facilities.length > 0 || Boolean(business.price_band_label);
  const visibleSections = SECTIONS.filter(({ id }) => {
    if (id === "produtos") return showProducts;
    if (id === "fotos") return photos.length > 0;
    if (id === "informacoes") return showInfo;
    return true;
  });
  const visibleSectionKey = visibleSections.map(({ id }) => id).join(" ");

  const navigateToSection = (event: MouseEvent<HTMLAnchorElement>, sectionId: SectionId) => {
    event.preventDefault();
    const nextHash = `#${sectionId}`;
    if (window.location.hash !== nextHash) window.history.pushState(null, "", nextHash);
    setActiveSection(sectionId);
    document.getElementById(sectionId)?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  };

  useEffect(() => {
    const syncActiveSection = () => setActiveSection(readActiveSection());
    window.addEventListener("hashchange", syncActiveSection);
    window.addEventListener("popstate", syncActiveSection);
    return () => {
      window.removeEventListener("hashchange", syncActiveSection);
      window.removeEventListener("popstate", syncActiveSection);
    };
  }, []);

  // A aba acompanha o que está na tela enquanto a pessoa rola.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entered = entries.find((entry) => entry.isIntersecting);
        if (entered && isSectionId(entered.target.id)) setActiveSection(entered.target.id);
      },
      { rootMargin: "-25% 0px -70% 0px" },
    );
    visibleSectionKey.split(" ").forEach((id) => {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, [visibleSectionKey]);

  useEffect(() => {
    const navigation = document.querySelector<HTMLElement>(".bd-tabs > .bd-container");
    const activeLink = navigation?.querySelector<HTMLElement>(`a[href="#${activeSection}"]`);
    if (!navigation || !activeLink || navigation.scrollWidth <= navigation.clientWidth) return;
    const nextLeft = activeLink.offsetLeft - (navigation.clientWidth - activeLink.offsetWidth) / 2;
    navigation.scrollTo({ left: Math.max(0, nextLeft), behavior: scrollBehavior() });
  }, [activeSection]);

  // Um botão principal só, na ordem: WhatsApp, entrar para ver, mensagem, telefone.
  // Enquanto o contato não chega, nenhum toque pode cair no botão errado.
  let primaryAction: ReactNode = null;
  if (whatsappHref) {
    primaryAction = (
      <SafeLink className="bd-order-button" href={whatsappHref} target="_blank">
        <MessageCircle aria-hidden="true" /> {primaryContactLabel}
      </SafeLink>
    );
  } else if (contactLoading) {
    primaryAction = (
      <button className="bd-order-button" type="button" disabled aria-busy="true">
        <MessageCircle aria-hidden="true" /> Buscando contato…
      </button>
    );
  } else if (contactNeedsLogin) {
    primaryAction = (
      <Link className="bd-order-button" to={loginHref}>
        <LogIn aria-hidden="true" /> Entrar para ver o contato
      </Link>
    );
  } else if (onMessage) {
    primaryAction = (
      <button className="bd-order-button" type="button" onClick={onMessage}>
        <MessageCircle aria-hidden="true" /> Enviar mensagem
      </button>
    );
  } else if (phoneHref) {
    primaryAction = (
      <SafeLink className="bd-order-button" href={phoneHref}>
        <Phone aria-hidden="true" /> Ligar para {phone}
      </SafeLink>
    );
  }
  const phoneIsPrimary = Boolean(phoneHref) && !whatsappHref && !contactLoading && !onMessage;

  return (
    <div
      className="bd-page community-scope community-subject"
      data-subject={getBusinessCategorySubject(business.category)}
    >
      <header className="bd-header">
        <div className="bd-container bd-header-inner">
          <Link className="bd-icon-button" to={businessDirectoryUrl} aria-label="Voltar para empresas">
            <ArrowLeft aria-hidden="true" />
          </Link>
          <Link className="bd-brand" to="/" aria-label="Achegue-se — início">
            <AchegueMark className="bd-brand-mark" /><strong>achegue-se</strong>
          </Link>
          <nav className="bd-main-nav" aria-label="Navegação principal">
            <Link to={businessDirectoryUrl}>Empresas</Link>
            <Link to={`${territoryUrl}/mapa`}>Mapa</Link>
            <Link to={`${territoryUrl}/perto-de-mim`}>Perto de mim</Link>
          </nav>
          <Link className="bd-global-search" to={`${territoryUrl}/busca`}>
            <Search aria-hidden="true" /><span>Buscar empresas e lugares</span>
          </Link>
          <Link className="bd-login" to={isAuthenticated ? ACCOUNT_PATHS.home : AUTH_PATHS.login}>
            {isAuthenticated ? "Minha conta" : "Entrar"}
          </Link>
          <button
            type="button"
            className="bd-icon-button bd-save"
            onClick={onToggleFavorite}
            aria-pressed={isFavorite ?? undefined}
            aria-label={isFavorite === null ? "Favorito indisponível no momento; toque para tentar novamente" : "Salvar empresa"}
            disabled={favoriteLoading}
          >
            <Heart aria-hidden="true" />
          </button>
          <button type="button" className="bd-icon-button" onClick={onShare} aria-label="Compartilhar empresa">
            <Share2 aria-hidden="true" />
          </button>
        </div>
      </header>

      <main id="bd-content" tabIndex={-1} data-skip-target>
        <section className="bd-hero" aria-labelledby="bd-title">
          <div className={`bd-cover ${cover ? "" : "community-cover"}`.trim()} aria-hidden="true">
            {cover ? <img src={cover} alt="" /> : null}
          </div>
          <div className="bd-container bd-identity">
            <BusinessTile className="bd-logo" category={business.category} logoUrl={business.logo_url} />
            <div className="bd-title-block">
              <h1 id="bd-title">
                {business.name}
                {business.is_verified ? (
                  <BadgeCheck className="bd-verified" role="img" aria-label="Empresa verificada" />
                ) : null}
              </h1>
              <p className="bd-kicker"><b>{categoryLabel}</b> em {neighborhood}</p>
              <p className="bd-signals">
                {statusTone ? (
                  <span className="bd-status" data-tone={statusTone}>
                    {getPublicOpenStatusLabel({ open: displayedOpen, todayHours: openStatus.todayHours })}
                  </span>
                ) : null}
                {openStatus.todayHours ? <span>Hoje: {openStatus.todayHours}</span> : null}
                {hasReviews ? (
                  <span className="bd-score">
                    <Star aria-hidden="true" /> {formatScore(rating)}
                    <small>({reviewCount} {reviewCount === 1 ? "avaliação" : "avaliações"})</small>
                  </span>
                ) : null}
                {recommendations > 0 ? (
                  <span>
                    <ThumbsUp aria-hidden="true" /> {recommendations}{" "}
                    {recommendations === 1 ? "recomenda" : "recomendam"}
                  </span>
                ) : null}
              </p>
            </div>
            <div className="bd-actions">
              {primaryAction}
              {phoneHref && !phoneIsPrimary ? (
                <SafeLink className="bd-phone" href={phoneHref}>
                  <Phone aria-hidden="true" /> Ligar <span>{phone}</span>
                </SafeLink>
              ) : null}
              {onRoute ? (
                <button className="bd-route-button" type="button" onClick={onRoute}>
                  <Navigation aria-hidden="true" /> Como chegar
                </button>
              ) : null}
              {onMessage && (whatsappHref || contactNeedsLogin) && isAuthenticated ? (
                <button className="bd-secondary" type="button" onClick={onMessage}>
                  <MessageCircle aria-hidden="true" /> Mensagem
                </button>
              ) : null}
            </div>
          </div>
        </section>

        <nav className="bd-tabs" aria-label="Seções da empresa">
          <div className="bd-container">
            {visibleSections.map(({ id, label }) => (
              <a
                key={id}
                href={`#${id}`}
                aria-current={activeSection === id ? "true" : undefined}
                onClick={(event) => navigateToSection(event, id)}
              >
                {label}
              </a>
            ))}
          </div>
        </nav>

        <div className="bd-container bd-content">
          <div className="bd-column">
            <section className="bd-section" id="visao-geral" aria-labelledby="bd-about-title">
              <h2 id="bd-about-title">Sobre</h2>
              <p className="bd-about">
                {business.description?.trim() || "Esta empresa ainda não contou a história dela por aqui."}
              </p>
              {specialties.length > 0 ? (
                <ul className="bd-tags">{specialties.map((item) => <li key={item}>{item}</li>)}</ul>
              ) : null}
              {instagramHref || facebookHref || websiteHref ? (
                <div className="bd-social">
                  {instagramHref ? <SafeLink href={instagramHref} target="_blank"><Instagram aria-hidden="true" /> Instagram</SafeLink> : null}
                  {facebookHref ? <SafeLink href={facebookHref} target="_blank"><Facebook aria-hidden="true" /> Facebook</SafeLink> : null}
                  {websiteHref ? <SafeLink href={websiteHref} target="_blank"><Globe2 aria-hidden="true" /> Site</SafeLink> : null}
                </div>
              ) : null}
            </section>

            {showProducts ? (
              <section className="bd-section" id="produtos" aria-labelledby="bd-products-title">
                <h2 id="bd-products-title">{isFoodBusiness ? "O que tem para pedir" : "Produtos e serviços"}</h2>
                {productsError ? (
                  <LoadError
                    title={visibleProducts.length > 0 ? "Não foi possível atualizar o catálogo" : "Não foi possível carregar o catálogo"}
                    detail={visibleProducts.length > 0 ? "O que aparece abaixo pode estar desatualizado." : "Isso não significa que a empresa não tenha produtos e serviços."}
                    onRetry={onRetryProducts}
                  />
                ) : null}
                {visibleProducts.length === 0 && productsLoading && !productsError ? (
                  <p className="bd-about" role="status">Carregando catálogo…</p>
                ) : null}
                {visibleProducts.length > 0 ? (
                  <ul className="bd-products">
                    {visibleProducts.map((product) => {
                      const { promotionalPrice, regularPrice } = resolveProductPrice(
                        product.price,
                        product.promotional_price,
                      );
                      return (
                        <li key={product.id}>
                          <div>
                            <strong>{product.name}</strong>
                            {product.description ? <p>{product.description}</p> : null}
                            <span className="bd-price">
                              {resolveDetailProductPriceLabel(product)}
                              {promotionalPrice !== null && regularPrice !== null ? <s>{formatBrl(regularPrice)}</s> : null}
                            </span>
                          </div>
                          <ProductPhoto url={product.image_url} />
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                {activeProducts.length > visibleProducts.length ? (
                  <p className="bd-products-more">
                    Mostrando {visibleProducts.length} de {activeProducts.length} itens.
                  </p>
                ) : null}
              </section>
            ) : null}

            {photos.length > 0 ? (
              <section className="bd-section" id="fotos" aria-labelledby="bd-photos-title">
                <h2 id="bd-photos-title">Fotos</h2>
                <div className="bd-photos" data-count={Math.min(photos.length, 5)}>
                  {photos.slice(0, 5).map((photo, index) => (
                    <button
                      key={`${index}-${photo}`}
                      type="button"
                      onClick={() => openPhoto(index)}
                      aria-label={`Ampliar foto ${index + 1} de ${photos.length}`}
                    >
                      <img src={photo} alt={`${business.name}, foto ${index + 1}`} loading="lazy" decoding="async" />
                      {index === 4 && photos.length > 5 ? (
                        <span><Camera aria-hidden="true" /> +{photos.length - 5}</span>
                      ) : null}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="bd-section" id="avaliacoes" aria-labelledby="bd-reviews-title">
              <h2 id="bd-reviews-title">Quem conhece, recomenda</h2>
              <div className="bd-recommend">
                <p>
                  {recommendations > 0 ? (
                    <><strong>{recommendations}</strong> {recommendations === 1 ? "pessoa recomenda" : "pessoas recomendam"} este lugar.</>
                  ) : (
                    "Ninguém recomendou ainda. Se você conhece este lugar, comece você."
                  )}
                  {hasReviews ? (
                    <> A nota média é <strong>{formatScore(rating)}</strong>, em {reviewCount} {reviewCount === 1 ? "avaliação" : "avaliações"}.</>
                  ) : null}
                </p>
                <button
                  type="button"
                  onClick={onToggleRecommendation}
                  aria-pressed={isRecommended ?? undefined}
                  aria-label={isRecommended === null ? "Recomendação indisponível no momento; toque para tentar novamente" : undefined}
                  disabled={recommendationLoading}
                >
                  <ThumbsUp aria-hidden="true" /> {isRecommended ? "Você recomenda" : "Recomendar"}
                </button>
              </div>
            </section>
          </div>

          <aside className="bd-column bd-side" aria-label="Horários e endereço">
            {showInfo ? (
              <section className="bd-section" id="informacoes" aria-labelledby="bd-info-title">
                <h2 id="bd-info-title">Horários e atendimento</h2>
                {hasHours && openingHours ? (
                  <BusinessWeekHours hours={openingHours} />
                ) : openStatus.todayHours ? (
                  <p className="bd-about">Hoje: {openStatus.todayHours}</p>
                ) : null}
                <InfoList title="Como atende" items={serviceModes} />
                <InfoList title="Pagamento" items={payments} />
                <InfoList title="No local" items={facilities} />
                <InfoList title="Faixa de preço" items={business.price_band_label ? [business.price_band_label] : []} />
              </section>
            ) : null}

            <section className="bd-section" id="localizacao" aria-labelledby="bd-location-title">
              <h2 id="bd-location-title">Onde fica</h2>
              <Link className="bd-map" to={mapHref} aria-label={`Abrir ${physicalCoordinates ? business.name : territoryName} no mapa`}>
                {mapCoordinates ? (
                  <LazyMiniMap
                    latitude={mapCoordinates.latitude}
                    longitude={mapCoordinates.longitude}
                    zoom={physicalCoordinates ? 16 : 14}
                    height="100%"
                    className="h-full w-full"
                    showControls={false}
                    interactive={false}
                    fallbackClassName="bg-territory-raised"
                  />
                ) : (
                  <span className="bd-map-unavailable"><MapPin aria-hidden="true" /> Ainda sem ponto no mapa</span>
                )}
              </Link>
              <p className="bd-address">
                <strong>{address || neighborhood}</strong>
                {address
                  ? institutional.locationText || business.location?.full_name || territoryName
                  : "A empresa ainda não informou o endereço. O mapa mostra o bairro."}
              </p>
            </section>
            {ownershipSection}
          </aside>

          {relatedState === "error" || related.length > 0 ? (
            <section className="bd-section bd-related" aria-labelledby="bd-related-title">
              <h2 id="bd-related-title">Empresas relacionadas</h2>
              {relatedState === "error" ? (
                <LoadError
                  title="Não foi possível carregar empresas relacionadas"
                  detail="Isso não significa que não haja empresas próximas."
                  onRetry={onRetryNearby}
                />
              ) : (
                <ul>
                  {related.map((item) => {
                    const locationLabel = resolveRelatedBusinessLocationLabel(item);
                    const content = (
                      <>
                        <BusinessTile category={item.category} logoUrl={item.imageUrl || item.logoUrl} />
                        <span>
                          <strong>{item.name}</strong>
                          <small>
                            {resolvePublicBusinessCategoryLabel(item.category)}
                            {locationLabel ? `, ${locationLabel}` : ""}
                          </small>
                        </span>

                      </>
                    );
                    // Sem URL canônica, o relacionado não vira link para o
                    // diretório: continua visível, sem destino fingido.
                    return (
                      <li key={item.id}>
                        {item.canonicalUrl ? <Link to={item.canonicalUrl}>{content}</Link> : <div>{content}</div>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ) : null}

          <AccessibilityTrigger className="bd-accessibility" />
        </div>
      </main>

      {primaryAction ? <div className="bd-bottom-bar">{primaryAction}</div> : null}

      {photos.length > 0 ? (
        <BusinessPhotoViewer
          businessName={business.name}
          photos={photos}
          index={safePhotoIndex}
          open={photoViewerOpen}
          onOpenChange={setPhotoViewerOpen}
          onIndexChange={setPhotoIndex}
        />
      ) : null}
    </div>
  );
}
