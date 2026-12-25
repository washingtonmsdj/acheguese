import { Helmet } from "react-helmet-async";

import { moduleSeoRobots } from "@/core/routing/seo/territorialSeoPolicy";
import { buildPublicAbsoluteUrl } from "@/shared/config/publicAppOrigin";
import { isMenuItemSellable } from "@/core/business/services/menuItemAvailability";
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";

import type { PublicGastronomySnapshot } from "@/core/business/types/publicSnapshots";

type GastronomyDetailSeoProps = {
  snapshot: PublicGastronomySnapshot | undefined;
  business: PublicGastronomySnapshot["gastronomy"]["business"];
  profile: PublicGastronomySnapshot["gastronomy"]["profile"];
  menu: PublicGastronomySnapshot["gastronomy"]["menu"];
  communityScoped?: boolean;
  canonicalPathOverride?: string;
  gastronomyCanonicalUrl: string | null;
  gastronomyHomeUrl: string;
};

export function GastronomyDetailSeo({
  snapshot,
  business,
  profile,
  menu,
  communityScoped = false,
  canonicalPathOverride,
  gastronomyCanonicalUrl,
  gastronomyHomeUrl,
}: GastronomyDetailSeoProps) {
  const seoTitle =
    snapshot?.seo.title ??
    `${business.name ?? "Gastronomia"} - Cardapio | Achegue-se`;
  const seoDescription =
    snapshot?.seo.description ??
    `${business.description ?? ""} - cardapio, precos e pedidos online.`;
  const canonicalHref = canonicalPathOverride
    ? buildPublicAbsoluteUrl(canonicalPathOverride)
    : gastronomyCanonicalUrl?.startsWith("/")
      ? buildPublicAbsoluteUrl(gastronomyCanonicalUrl)
      : gastronomyCanonicalUrl?.startsWith("http")
        ? gastronomyCanonicalUrl
        : buildPublicAbsoluteUrl(window.location.pathname);
  // Modulo gastronomia pausado nao sai indexavel pelo snapshot: mesmo
  // gate do sitemap/territorialSeoPolicy, libera sozinho ao ativar.
  const robotsContent = moduleSeoRobots(
    "gastronomy",
    communityScoped,
    snapshot?.seo.shouldNoIndex
      ? "noindex, nofollow"
      : (snapshot?.seo.robots ?? "index, follow, max-image-preview:large"),
  );
  // Onda SEO 17: JSON-LD so sai em pagina indexavel — mesmo gate das
  // demais entidades (ondas 11/16). Com o modulo pausado ou a entidade
  // em noindex, Restaurant/Menu/BreadcrumbList contradiziam o robots.
  const seoIndexable = robotsContent.startsWith("index");

  const imageCandidates = [
    business.banner_url,
    business.logo_url,
    snapshot?.institutional.bannerUrl,
    snapshot?.institutional.logoUrl,
    ...(snapshot?.institutional.photos ?? []),
  ].filter(
    (value): value is string =>
      typeof value === "string" && value.trim().length > 0,
  );
  const resolvedOgImage = imageCandidates
    .map((candidate) => resolveMediaAssetSource(candidate))
    .find((candidate): candidate is string => candidate !== null);
  const ogImage = resolvedOgImage
    ? resolvedOgImage.startsWith("http")
      ? resolvedOgImage
      : buildPublicAbsoluteUrl(resolvedOgImage)
    : buildPublicAbsoluteUrl("/og-image.png");
  const cuisineValues = [
    profile.cuisine_type,
    ...(profile.cuisine_subtypes ?? []),
  ].filter(
    (value): value is string =>
      typeof value === "string" && value.trim().length > 0,
  );
  const menuSections =
    menu?.categories
      .filter(
        (category) =>
          category.is_available &&
          category.items.some((item) => isMenuItemSellable(item)),
      )
      .map((category) => ({
        "@type": "MenuSection",
        name: category.name,
        description: category.description,
        hasMenuItem: category.items
          .filter((item) => isMenuItemSellable(item))
          .map((item) => ({
            "@type": "MenuItem",
            name: item.name,
            description: item.description,
            image: item.image_url,
            ...(typeof item.base_price === "number" &&
            Number.isFinite(item.base_price) &&
            item.base_price >= 0
              ? {
                  offers: {
                    "@type": "Offer",
                    priceCurrency: "BRL",
                    price: item.base_price,
                    availability: "https://schema.org/InStock",
                  },
                }
              : {}),
          })),
      })) ?? [];
  const restaurantSchema = {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: business.name ?? snapshot?.institutional.name ?? "Restaurante",
    description:
      business.description || snapshot?.institutional.description || undefined,
    url: canonicalHref,
    image: imageCandidates.length > 0 ? imageCandidates : undefined,
    telephone:
      business.whatsapp ||
      business.phone ||
      snapshot?.institutional.whatsapp ||
      snapshot?.institutional.phone ||
      undefined,
    servesCuisine: cuisineValues.length > 0 ? cuisineValues : undefined,
    priceRange: profile.price_range,
    acceptsReservations: profile.accepts_reservations || undefined,
    address: {
      "@type": "PostalAddress",
      streetAddress:
        [business.address?.street, business.address?.number]
          .filter(Boolean)
          .join(", ") ||
        business.business_address ||
        undefined,
      addressLocality: business.business_city || undefined,
      addressRegion: business.business_state || undefined,
      postalCode:
        business.address?.postal_code || business.business_zip || undefined,
      addressCountry: "BR",
    },
    geo:
      typeof business.address?.latitude === "number" &&
      typeof business.address?.longitude === "number"
        ? {
            "@type": "GeoCoordinates",
            latitude: business.address.latitude,
            longitude: business.address.longitude,
          }
        : undefined,
    aggregateRating: (() => {
      const ratingValue =
        snapshot?.institutional.rating || business.rating || 0;
      return snapshot?.institutional.reviewCount &&
        snapshot.institutional.reviewCount > 0 &&
        ratingValue >= 1 &&
        ratingValue <= 5
        ? {
            "@type": "AggregateRating",
            ratingValue,
            reviewCount: snapshot.institutional.reviewCount,
            bestRating: 5,
            worstRating: 1,
          }
        : undefined;
    })(),
    hasMenu:
      menuSections.length > 0
        ? {
            "@type": "Menu",
            name: `Cardapio ${business.name ?? "Restaurante"}`,
            url: canonicalHref,
            hasMenuSection: menuSections,
          }
        : undefined,
  };
  const menuSchema =
    menuSections.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "Menu",
          name: `Cardapio ${business.name ?? "Restaurante"}`,
          url: canonicalHref,
          hasMenuSection: menuSections,
        }
      : null;
  const breadcrumbsSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Início",
        item: window.location.origin,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Gastronomia",
        item: `${window.location.origin}${gastronomyHomeUrl}`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: business.name ?? "Restaurante",
        item: canonicalHref,
      },
    ],
  };

  return (
    <Helmet>
      <title>{seoTitle}</title>
      <meta name="description" content={seoDescription} />
      <meta name="robots" content={robotsContent} />
      <link rel="canonical" href={canonicalHref} />
      <meta property="og:type" content="restaurant.restaurant" />
      <meta property="og:title" content={seoTitle} />
      <meta property="og:description" content={seoDescription} />
      <meta property="og:url" content={canonicalHref} />
      <meta property="og:image" content={ogImage} />
      <meta property="og:site_name" content="Achegue-se" />
      <meta property="og:locale" content="pt_BR" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={seoTitle} />
      <meta name="twitter:description" content={seoDescription} />
      <meta name="twitter:image" content={ogImage} />
      {seoIndexable ? (
        <script type="application/ld+json">
          {JSON.stringify(restaurantSchema).replace(/</g, "\\u003c")}
        </script>
      ) : null}
      {seoIndexable && menuSchema ? (
        <script type="application/ld+json">
          {JSON.stringify(menuSchema).replace(/</g, "\\u003c")}
        </script>
      ) : null}
      {seoIndexable ? (
        <script type="application/ld+json">
          {JSON.stringify(breadcrumbsSchema).replace(/</g, "\\u003c")}
        </script>
      ) : null}
    </Helmet>
  );
}
