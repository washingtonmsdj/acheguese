import React from "react";
import { Helmet } from "react-helmet-async";
import { buildBusinessCityListingUrl } from "@/core/business/utils/businessPublicUrls";
import { buildPublicAbsoluteUrl, getPublicAppOrigin } from "@/shared/config/publicAppOrigin";
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";

interface BusinessSEOProps {
  name: string;
  description: string;
  image?: string;
  url: string;
  category?: string;
  rating?: number;
  reviewCount?: number;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  city?: string;
  state?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  priceRange?: string;
  openingHours?: Record<string, { open: string; close: string } | { closed: true }>;
  paymentMethods?: string[];
  schemaType?: "LocalBusiness" | "Restaurant";
  robots?: string;
}

function isAbsoluteUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

/**
 * Coordenada publicável no SEO somente como par provado: finito, dentro da
 * faixa WGS84 e nunca o sentinela (0,0) — o valor que sobra quando ninguém
 * geocodificou o endereço (um ponto no oceano). Meio-par também não publica:
 * latitude sozinha no meta afirmaria uma localização que não foi provada.
 * Um eixo zero sozinho é lugar real (equador/meridiano) e passa.
 */
function resolveGeoCoordinates(
  latitude?: number,
  longitude?: number,
): { latitude: number; longitude: number } | null {
  if (
    typeof latitude !== "number" ||
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    typeof longitude !== "number" ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180 ||
    (latitude === 0 && longitude === 0)
  ) {
    return null;
  }
  return { latitude, longitude };
}

function slugToLabel(value?: string): string | undefined {
  if (!value) return undefined;
  return value
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function parseBusinessTerritoryFromUrl(url: string): { state?: string; city?: string } {
  try {
    const parsed = new URL(url, getPublicAppOrigin() || "http://localhost");
    const parts = parsed.pathname.split("/").filter(Boolean);
    const moduleIndex = parts.indexOf("empresas");
    if (moduleIndex === -1) return {};

    // URL canonica do app e territory-first:
    // /:state/:city/:territorio/empresas/:slug (ou, sem territorio,
    // /:state/:city/empresas/:slug) — estado e cidade vem ANTES do
    // segmento do modulo. Ler os segmentos seguintes ao modulo lia o
    // slug como "estado" e deixava a cidade vazia, matando o ramo da
    // listagem da cidade no breadcrumb (fallback generico).
    if (moduleIndex >= 2) {
      return {
        state: parts[0],
        city: parts[1],
      };
    }

    // Forma legada module-first: /empresas/:state/:city/...
    return {
      state: parts[moduleIndex + 1],
      city: parts[moduleIndex + 2],
    };
  } catch {
    return {};
  }
}

function getSchemaDayName(day: string): string | null {
  switch (day) {
    case "segunda":
      return "Mo";
    case "terca":
      return "Tu";
    case "quarta":
      return "We";
    case "quinta":
      return "Th";
    case "sexta":
      return "Fr";
    case "sabado":
      return "Sa";
    case "domingo":
      return "Su";
    default:
      return null;
  }
}

export default function BusinessSEO({
  name,
  description,
  image,
  url,
  category,
  rating,
  reviewCount,
  address,
  phone,
  email,
  website,
  city,
  state,
  country = "BR",
  latitude,
  longitude,
  priceRange,
  openingHours,
  paymentMethods,
  schemaType = "LocalBusiness",
  robots = "index, follow, max-image-preview:large",
}: BusinessSEOProps) {
  const geoCoordinates = resolveGeoCoordinates(latitude, longitude);
  const absoluteUrl = isAbsoluteUrl(url) ? url : buildPublicAbsoluteUrl(url);
  const parsedTerritory = parseBusinessTerritoryFromUrl(absoluteUrl);
  const seoState = (state || parsedTerritory.state || "").toUpperCase() || undefined;
  const seoCity = slugToLabel(city || parsedTerritory.city);
  const companiesListingPath =
    parsedTerritory.state && parsedTerritory.city
      ? buildBusinessCityListingUrl(parsedTerritory.state, parsedTerritory.city)
      : "/empresas";

  const title = `${name} | Achegue-se`;
  const fullDescription = description || `Conheca ${name} - ${category || "Empresa local"}`;
  // og:image só de referência canônica media-assets (ou relativo de
  // código); URL externa persistida não vira imagem de compartilhamento.
  const resolvedImage = resolveMediaAssetSource(image);
  const imageUrl = resolvedImage
    ? isAbsoluteUrl(resolvedImage)
      ? resolvedImage
      : buildPublicAbsoluteUrl(resolvedImage)
    : buildPublicAbsoluteUrl("/og-image.png");

  const formatOpeningHours = () => {
    if (!openingHours) return undefined;

    const hours: string[] = [];
    Object.entries(openingHours).forEach(([day, schedule]) => {
      if (typeof schedule !== "object" || schedule === null) return;
      if ("closed" in schedule && schedule.closed) return;
      if ("open" in schedule && "close" in schedule) {
        const schemaDay = getSchemaDayName(day);
        const validTime = /^([01]\d|2[0-3]):[0-5]\d$/;
        if (
          schemaDay &&
          validTime.test(schedule.open) &&
          validTime.test(schedule.close)
        ) {
          hours.push(`${schemaDay} ${schedule.open}-${schedule.close}`);
        }
      }
    });

    return hours.length > 0 ? hours : undefined;
  };

  const businessSchema = {
    "@context": "https://schema.org",
    "@type": schemaType,
    name,
    description: fullDescription,
    image: imageUrl,
    url: absoluteUrl,
    "@id": absoluteUrl,
    ...(category && { category }),
    ...(address && {
      address: {
        "@type": "PostalAddress",
        streetAddress: address,
        ...(seoCity ? { addressLocality: seoCity } : {}),
        ...(seoState ? { addressRegion: seoState } : {}),
        addressCountry: country,
      },
    }),
    ...(phone && { telephone: phone }),
    ...(email && { email }),
    ...(website && isAbsoluteUrl(website) && { sameAs: [website] }),
    ...(geoCoordinates && {
        geo: {
          "@type": "GeoCoordinates",
          latitude: geoCoordinates.latitude,
          longitude: geoCoordinates.longitude,
        },
      }),
    ...(priceRange && { priceRange }),
    ...(formatOpeningHours() && { openingHours: formatOpeningHours() }),
    ...(paymentMethods && paymentMethods.length > 0 && {
      paymentAccepted: paymentMethods.join(", "),
    }),
    ...(rating &&
      rating >= 1 &&
      rating <= 5 &&
      reviewCount &&
      reviewCount > 0 && {
        aggregateRating: {
          "@type": "AggregateRating",
          ratingValue: rating,
          reviewCount,
          bestRating: 5,
          worstRating: 1,
        },
      }),
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Inicio",
        item: buildPublicAbsoluteUrl("/"),
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Empresas",
        item: buildPublicAbsoluteUrl(companiesListingPath),
      },
      {
        "@type": "ListItem",
        position: 3,
        name,
        item: absoluteUrl,
      },
    ],
  };

  return (
    <Helmet>
      <title>{title}</title>
      <meta name="description" content={fullDescription} />
      <meta name="robots" content={robots} />
      <meta name="googlebot" content={robots} />

      <meta property="og:type" content="business.business" />
      <meta property="og:url" content={absoluteUrl} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={fullDescription} />
      <meta property="og:image" content={imageUrl} />
      <meta property="og:image:alt" content={`Foto de ${name}`} />
      <meta property="og:site_name" content="Achegue-se" />
      <meta property="og:locale" content="pt_BR" />
      {phone && <meta property="business:contact_data:phone_number" content={phone} />}
      {address && <meta property="business:contact_data:street_address" content={address} />}
      {geoCoordinates && <meta property="place:location:latitude" content={geoCoordinates.latitude.toString()} />}
      {geoCoordinates && <meta property="place:location:longitude" content={geoCoordinates.longitude.toString()} />}

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:url" content={absoluteUrl} />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={fullDescription} />
      <meta name="twitter:image" content={imageUrl} />
      <meta name="twitter:image:alt" content={`Foto de ${name}`} />

      {/\.(png|jpe?g|webp|gif)(\?|$)/i.test(imageUrl) && (
        <meta
          property="og:image:type"
          content={`image/${imageUrl.match(/\.(png|jpe?g|webp|gif)(\?|$)/i)?.[1].toLowerCase().replace("jpg", "jpeg")}`}
        />
      )}
      <link rel="canonical" href={absoluteUrl} />

      <script type="application/ld+json">{JSON.stringify(businessSchema).replace(/</g, "\\u003c")}</script>
      <script type="application/ld+json">{JSON.stringify(breadcrumbSchema).replace(/</g, "\\u003c")}</script>
    </Helmet>
  );
}
