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
const PopulationSection = lazy(() =>
  import("./NordestePopulation").then((m) => ({
    default: m.PopulationSection,
  })),
);
import { SEO } from "@/shared/components/seo/SEO";
import { ComplexHill } from "./ComplexHill";
import { NordesteShell } from "./NordesteShell";
import { ArrowIcon, MapIcon, SearchIcon, SmartLink } from "./NordesteUi";
import { areaPath, NORDESTE_HOME } from "./nordeste/areas";
import { BUSINESSES, type HoodSlug } from "./nordeste/territoryContent";
import {
  CITY,
  COMMUNITY_NAME,
  COMMUNITY_SHORT,
  NEIGHBORHOOD_COUNT_WORD,
  NEIGHBORHOOD_NAMES_LABEL,
  NEIGHBORHOODS,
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

/** Cor da capa de cada bairro, na ordem em que aparecem. */
const HOOD_SUBJECTS = ["pergunta", "recomendacao", "alerta", "evento"] as const;

const businessesIn = (slug: HoodSlug | null) =>
  BUSINESSES.filter((b) => b.hood === slug).length;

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

  return (
    <NordesteShell current="inicio">
        <SEO
          title={`${COMMUNITY_SHORT}, ${CITY}: comércio, comida, serviços e mapa`}
          description={`Comércio, comida, serviços e agenda do ${COMMUNITY_NAME}, em ${CITY}.`}
          url={NORDESTE_HOME}
        />

        <section className="nh-hero" aria-labelledby="nh-hero-title">
          <div className="nh-hero-copy">
            <h1 id="nh-hero-title">O seu bairro inteiro, em um só lugar.</h1>
            <p className="nh-hero-lead">
              Comércio, comida, serviços e agenda do {COMMUNITY_NAME}.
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
                placeholder="Farmácia, pizza, padaria…"
                value={heroQuery}
                onChange={(e) => setHeroQuery(e.target.value)}
              />
              <button type="submit" className="nh-search-go">Buscar</button>
            </form>

            <div className="nh-quick-list" role="group" aria-label="Buscas rápidas">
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

          <ComplexHill />

          <img
            className="nh-hero-photo"
            src="/images/home/achegue-se-community-hero-v1.webp"
            srcSet="/images/home/achegue-se-community-hero-v1-768.webp 768w, /images/home/achegue-se-community-hero-v1.webp 1536w"
            sizes="(min-width: 961px) 40rem, 100vw"
            alt=""
            width="1536"
            height="1024"
          />
        </section>

        {/* ── Bairros ───────────────────────────────────────── */}
        <section className="nh-section nh-hoods" aria-labelledby="nh-hoods-title">
          <div className="nh-container">
            <div className="nh-section-head">
              <h2 id="nh-hoods-title">{NEIGHBORHOOD_COUNT_WORD} bairros, um só Complexo</h2>
              <p className="nh-section-lead">Escolha o seu e veja quem atende por perto.</p>
            </div>
            <ul className="nh-hood-grid">
              {NEIGHBORHOODS.map((hood, i) => (
                <li key={hood.id}>
                  <Link
                    to={areaPath("comercio", { bairro: hood.slug ?? undefined })}
                    className="nh-hood community-cover community-subject"
                    data-subject={HOOD_SUBJECTS.at(i % HOOD_SUBJECTS.length)}
                  >
                    <span className="nh-hood-title">{hood.name}</span>
                    <span className="nh-hood-count">{businessesIn(hood.slug)} empresas</span>
                  </Link>
                </li>
              ))}
            </ul>
            <SmartLink className="nh-hood-map" href={LAUNCH_URLS.map}>
              <MapIcon />
              Ver tudo no mapa
            </SmartLink>
          </div>
        </section>

        <Suspense fallback={null}>
        <GastronomySection preview />
        <BusinessPreview />
        <ServicesSection preview />
        <AgendaSection preview />
        <CulturaSection preview />
        <PopulationSection preview />
        <OpportunitiesSection preview />
        </Suspense>

        {/* ── Convite ───────────────────────────────────────── */}
        <section className="nh-join community-cover" aria-labelledby="nh-join-title">
          <div className="nh-container">
            <h2 id="nh-join-title">Um bairro não é só um endereço.</h2>
            <p>
              É conversa na calçada, trabalho circulando e gente que se conhece
              pelo nome. Em {NEIGHBORHOOD_NAMES_LABEL}.
            </p>
            <div className="nh-join-actions">
              {!isAuthenticated ? (
                <SmartLink href={AUTH_PATHS.signup} className="nh-join-main">
                  Criar minha conta
                </SmartLink>
              ) : null}
              <SmartLink href={LAUNCH_URLS.portal} className="nh-join-more">
                Entrar no Complexo
                <ArrowIcon />
              </SmartLink>
            </div>
          </div>
        </section>
    </NordesteShell>
  );
}
