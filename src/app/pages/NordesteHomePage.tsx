import { lazy, Suspense, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AUTH_PATHS } from "@/core/auth/constants/authFlow";
import { LAUNCH_URLS } from "@/core/routing/config/territory";
// Secoes abaixo do hero entram lazy: o grafo estatico de todas elas
// segurava a primeira pintura da home (onda 175, fallback vazio).
const AgendaSection = lazy(() =>
  import("./NordesteAgenda").then((m) => ({ default: m.AgendaSection })),
);
const CulturaSection = lazy(() =>
  import("./NordesteCultura").then((m) => ({ default: m.CulturaSection })),
);
const BusinessPreview = lazy(() =>
  import("./NordesteDirectory").then((m) => ({ default: m.BusinessPreview })),
);
const GastronomySection = lazy(() =>
  import("./NordesteDirectory").then((m) => ({ default: m.GastronomySection })),
);
const OpportunitiesSection = lazy(() =>
  import("./NordesteDirectory").then((m) => ({
    default: m.OpportunitiesSection,
  })),
);
const ServicesSection = lazy(() =>
  import("./NordesteDirectory").then((m) => ({ default: m.ServicesSection })),
);
const ExploreSection = lazy(() =>
  import("./NordesteExplore").then((m) => ({ default: m.ExploreSection })),
);
const PopulationSection = lazy(() =>
  import("./NordestePopulation").then((m) => ({
    default: m.PopulationSection,
  })),
);
import { SEO } from "@/shared/components/seo/SEO";
import { NordesteShell } from "./NordesteShell";
import { ArrowIcon, MapIcon, PinIcon, SearchIcon, SmartLink } from "./NordesteUi";
import { areaPath, NORDESTE_HOME } from "./nordeste/areas";
import { SERVICE_PLACES_COUNT, VERIFIED_BUSINESSES_COUNT } from "./nordeste/directoryUtils";
import type { HoodSlug } from "./nordeste/territoryContent";
import {
  CITY,
  COMMUNITY_NAME,
  COMMUNITY_SHORT,
  NEIGHBORHOOD_COUNT,
  NEIGHBORHOOD_COUNT_WORD,
  NEIGHBORHOOD_NAMES_LABEL,
  NEIGHBORHOODS,
  STATE,
} from "./nordeste/territoryMeta";
import { useIsAuthenticated } from "./nordeste/useIsAuthenticated";

/** Atalhos do hero: termos que existem no diretório verificado. */
const QUICK_SEARCHES = [
  { label: "Farmácias", query: "farmácia" },
  { label: "Pizzarias", query: "pizzaria" },
  { label: "Padarias", query: "padaria" },
  { label: "Construção", query: "construção" },
  { label: "Óticas", query: "ótica" },
  { label: "Escolas", query: "escola" },
] as const;

/** Home do Complexo: vitrine com prévias; cada área tem página própria. */
export default function NordesteHomePage() {
  const navigate = useNavigate();
  const isAuthenticated = useIsAuthenticated();
  const [heroQuery, setHeroQuery] = useState("");

  const handleHeroSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    navigate(areaPath("comercio", { q: heroQuery.trim() }));
  };
  const runQuickSearch = (query: string) => navigate(areaPath("comercio", { q: query }));
  const handleHoodPick = (slug: HoodSlug | null) => {
    if (slug) navigate(areaPath("comercio", { bairro: slug }));
  };

  return (
    <NordesteShell current="inicio">
      <SEO
        title={`${COMMUNITY_SHORT}, ${CITY} — comércio, serviços e mapa`}
        description={`Empresas, serviços, gastronomia, agenda e mapa do ${COMMUNITY_NAME}, em ${CITY}. Descubra o que está perto de você.`}
        url={NORDESTE_HOME}
      />

        {/* ── Hero ──────────────────────────────────────────── */}
        <section className="nh-hero" aria-labelledby="nh-hero-title">
          <div className="nh-hero-bg" aria-hidden="true">
            <img
              src="/images/home/achegue-se-community-hero-v1.webp" srcSet="/images/home/achegue-se-community-hero-v1-768.webp 768w, /images/home/achegue-se-community-hero-v1.webp 1536w" sizes="100vw"
              alt=""
              width="1536"
              height="1024"
            />
          </div>
          <div className="nh-hero-overlay" aria-hidden="true" />

          <div className="nh-container nh-hero-content">
            <p className="nh-territory-badge">
              <PinIcon />
              <span className="nh-badge-name">{COMMUNITY_NAME}</span>
              <span className="nh-badge-short">{CITY}, {STATE}</span>
              <span className="nh-badge-sep" aria-hidden="true">·</span>
              <span className="nh-badge-city">{NEIGHBORHOOD_COUNT} bairros</span>
            </p>

            <h1 id="nh-hero-title">
              O bairro
              <br />
              que conecta.
              <strong>{COMMUNITY_SHORT}</strong>
            </h1>

            <p className="nh-hero-lead">
              Empresas, mapa, busca e tudo o que acontece perto de você —
              organizado pelo território onde você mora ou trabalha.
            </p>

            <form className="nh-search" role="search" onSubmit={handleHeroSearch}>
              <label htmlFor="nh-hero-search" className="nh-sr-only">
                Buscar no comércio do {COMMUNITY_SHORT}
              </label>
              <SearchIcon />
              <input
                id="nh-hero-search"
                type="search"
                inputMode="search"
                autoComplete="off"
                className="nh-search-input"
                placeholder="Farmácia, pizza, material de construção…"
                value={heroQuery}
                onChange={(e) => setHeroQuery(e.target.value)}
              />
              <button type="submit" className="nh-search-go">Buscar</button>
            </form>

            <div className="nh-quick" aria-label="Buscas rápidas">
              <span className="nh-quick-label">Mais buscados</span>
              <div className="nh-quick-list">
                {QUICK_SEARCHES.map((item) => (
                  <button
                    key={item.query}
                    type="button"
                    className="nh-quick-chip"
                    onClick={() => runQuickSearch(item.query)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="nh-hero-actions">
              <Link className="nh-cta-main" to={areaPath("servicos")}>
                Serviços do bairro
                <ArrowIcon />
              </Link>
              <SmartLink className="nh-cta-secondary" href={LAUNCH_URLS.map}>
                <MapIcon />
                Ver no mapa
              </SmartLink>
            </div>

            <div className="nh-hero-stats" role="list" aria-label="Fatos sobre o território">
              <div className="nh-stat-item" role="listitem">
                <span className="nh-stat-value">{VERIFIED_BUSINESSES_COUNT}</span>
                <span className="nh-stat-label">empresas verificadas</span>
              </div>
              <div className="nh-stat-item" role="listitem">
                <span className="nh-stat-value">{SERVICE_PLACES_COUNT}</span>
                <span className="nh-stat-label">serviços e espaços</span>
              </div>
              <div className="nh-stat-item" role="listitem">
                <span className="nh-stat-value">{NEIGHBORHOOD_COUNT}</span>
                <span className="nh-stat-label">bairros no Complexo</span>
              </div>
            </div>
          </div>
        </section>

        {/* ── Neighborhoods strip ───────────────────────────── */}
        <nav className="nh-hoods" aria-label="Bairros do Complexo">
          <div className="nh-container">
            <div className="nh-hoods-inner">
              <span className="nh-hoods-label">Bairros</span>
              {NEIGHBORHOODS.map((hood, i) => (
                <button
                  key={hood.id}
                  type="button"
                  className="nh-hood-item"
                  aria-label={`Ver o comércio de ${hood.name}`}
                  onClick={() => handleHoodPick(hood.slug)}
                >
                  <span className="nh-hood-num">{String(i + 1).padStart(2, "0")}</span>
                  <span className="nh-hood-name">{hood.name}</span>
                </button>
              ))}
            </div>
          </div>
        </nav>

        <Suspense fallback={null}>
        <ExploreSection />

        <ServicesSection preview />
        <BusinessPreview />
        <GastronomySection preview />
        <AgendaSection preview />
        <CulturaSection preview />
        <PopulationSection preview />
        <OpportunitiesSection preview />
        </Suspense>

        {/* ── Community ─────────────────────────────────────── */}
        <section className="nh-community" aria-labelledby="nh-community-title">
          <div className="nh-container nh-community-grid">
            <div className="nh-community-copy">
              <p className="nh-eyebrow">O território</p>
              <h2 id="nh-community-title">
                {NEIGHBORHOOD_COUNT_WORD} bairros,<br />uma só comunidade.
              </h2>
              <p>
                O {COMMUNITY_NAME} é um dos territórios mais densos e vivos de{" "}
                {CITY}. {NEIGHBORHOOD_NAMES_LABEL} formam juntos um território
                que pulsa com economia, cultura e gente que se conhece pelo
                nome.
              </p>
              <SmartLink href={LAUNCH_URLS.portal} className="nh-community-cta">
                Entrar no Complexo
                <ArrowIcon />
              </SmartLink>
            </div>

            <ul className="nh-hood-cards" aria-label="Detalhes dos bairros">
              {NEIGHBORHOODS.map((hood, i) => (
                <li key={hood.id}>
                  <SmartLink
                    href={LAUNCH_URLS.map}
                    className="nh-hood-card"
                    aria-label={`Ver ${hood.name} no mapa`}
                  >
                    <span className="nh-hood-card-num">{String(i + 1).padStart(2, "0")}</span>
                    <span className="nh-hood-card-name">{hood.name}</span>
                    <span className="nh-hood-card-desc">{hood.description}</span>
                    <span className="nh-hood-card-link">
                      Ver no mapa <ArrowIcon />
                    </span>
                  </SmartLink>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Manifesto ─────────────────────────────────────── */}
        <section className="nh-manifesto" aria-labelledby="nh-manifesto-title">
          <div className="nh-container nh-manifesto-inner">
            <span className="nh-manifesto-quote" aria-hidden="true">“</span>
            <div>
              <h2 id="nh-manifesto-title">
                Um bairro não é só<br />um endereço.
              </h2>
              <p className="nh-manifesto-sub">
                É conversa na calçada, trabalho circulando e gente que sabe
                onde encontrar. O Achegue-se começa no {COMMUNITY_NAME} para
                tornar visível a potência que já existe em cada rua.
              </p>
              <div className="nh-manifesto-actions">
                <SmartLink href={LAUNCH_URLS.portal} className="nh-manifesto-action">
                  Explorar o território
                  <ArrowIcon />
                </SmartLink>
                {!isAuthenticated ? (
                  <SmartLink href={AUTH_PATHS.signup} className="nh-manifesto-action nh-manifesto-action--outline">
                    Criar minha conta
                  </SmartLink>
                ) : null}
              </div>
            </div>
          </div>
        </section>
    </NordesteShell>
  );
}
