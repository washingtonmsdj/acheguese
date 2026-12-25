import { Link, useSearchParams } from "react-router-dom";
import { SEO } from "@/shared/components/seo/SEO";
import NotFound from "./NotFound";
import { AgendaSection } from "./NordesteAgenda";
import { CulturaSection } from "./NordesteCultura";
import {
  BusinessDirectory,
  OpportunitiesSection,
  ServicesSection,
  type GroupFilter,
  type HoodFilter,
} from "./NordesteDirectory";
import { GastronomyPage } from "./NordesteGastronomia";
import { PopulationSection } from "./NordestePopulation";
import { NordesteShell } from "./NordesteShell";
import { ArrowIcon } from "./NordesteUi";
import { AREA_SUBJECT, AREAS, areaPath, getArea, isAreaSlug, NORDESTE_HOME, type AreaSlug } from "./nordeste/areas";
import { BUSINESS_GROUP_LABELS, HOOD_LABELS, type BusinessGroup, type HoodSlug } from "./nordeste/territoryContent";
import { COMMUNITY_SHORT } from "./nordeste/territoryMeta";
import { parseBusHood, parsePlaceType } from "./nordeste/directoryUtils";
import type { PlaceType } from "./nordeste/territoryContent";

function parseHood(value: string | null): HoodFilter {
  return value && value in HOOD_LABELS && value !== "complexo" ? (value as HoodSlug) : "todos";
}
function parseGroup(value: string | null): GroupFilter {
  return value && value in BUSINESS_GROUP_LABELS ? (value as BusinessGroup) : "todos";
}

/** Comércio com filtros guardados na URL (dá para compartilhar uma busca). */
function CommerceArea() {
  const [params, setParams] = useSearchParams();
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value && value !== "todos") next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  return (
    <BusinessDirectory
      query={params.get("q") ?? ""}
      onQueryChange={(v) => update("q", v)}
      hood={parseHood(params.get("bairro"))}
      onHoodChange={(v) => update("bairro", v)}
      group={parseGroup(params.get("grupo"))}
      onGroupChange={(v) => update("grupo", v)}
    />
  );
}

/** Serviços com tipo e busca de linha na URL: /servicos?tipo=transporte&linha=lapa abre direto nas linhas. */
function ServicesArea() {
  const [params, setParams] = useSearchParams();
  const update = (key: string, value: string, fallback: string) => {
    const next = new URLSearchParams(params);
    if (value && value !== fallback) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  return (
    <ServicesSection
      type={parsePlaceType(params.get("tipo"))}
      onTypeChange={(v: PlaceType) => update("tipo", v, "saude")}
      busQuery={params.get("linha") ?? ""}
      busHood={parseBusHood(params.get("bairro"))}
      onBusHoodChange={(v) => update("bairro", v, "todos")}
      onBusQueryChange={(v) => update("linha", v, "")}
    />
  );
}

function AreaContent({ area }: { area: AreaSlug }) {
  switch (area) {
    case "servicos": return <ServicesArea />;
    case "comercio": return <CommerceArea />;
    case "gastronomia": return <GastronomyPage />;
    case "agenda": return <AgendaSection />;
    case "cultura": return <CulturaSection />;
    case "populacao": return <PopulationSection />;
    case "oportunidades": return <OpportunitiesSection />;
  }
}

/** O slug vem da rota (ver routes/sections/nordesteRoutes.tsx), nunca de um parâmetro livre. */
export default function NordesteAreaPage({ area }: { area: string }) {
  const valid = isAreaSlug(area);
  const meta = valid ? getArea(area) : null;

  // Área inexistente é 404 honesto (noindex), nunca redirect silencioso
  // para uma página indexável (soft-404).
  if (!valid || !meta) return <NotFound />;

  const others = AREAS.filter((a) => a.slug !== meta.slug);

  return (
    <NordesteShell current={meta.slug} crumb={meta.label}>
      {/* Canonical = areaPath sem query: filtros (?q=&bairro=) não viram
          URLs indexáveis duplicadas da mesma área. */}
      <SEO
        title={`${meta.title} · ${COMMUNITY_SHORT}`}
        description={meta.lead}
        url={areaPath(meta.slug)}
      />
      {meta.slug === "gastronomia" ? null : (
      <section className={`nh-area-hero nh-area-hero--${meta.slug} community-cover`} aria-labelledby="nh-area-title">
        <div className="nh-container">
          <nav className="nh-area-crumbs" aria-label="Caminho">
            <Link to={NORDESTE_HOME}>Início</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{meta.label}</span>
          </nav>
          <h1 id="nh-area-title">{meta.title}</h1>
          <p>{meta.lead}</p>
        </div>
      </section>
      )}

      <div className="nh-area-main">
        <AreaContent area={meta.slug} />
      </div>

      <section className="nh-section nh-area-next" aria-labelledby="nh-area-next-title">
        <div className="nh-container">
          <div className="nh-section-head">
            <h2 id="nh-area-next-title">Mais do Complexo</h2>
          </div>
          <ul className="nh-area-grid">
            {others.map((a) => (
              <li key={a.slug}>
                <Link to={areaPath(a.slug)} className="nh-area-card community-subject" data-subject={AREA_SUBJECT[a.slug]}>
                  <span className="nh-area-card-label">{a.label}</span>
                  <span className="nh-area-card-lead">{a.lead}</span>
                  <span className="nh-area-card-go" aria-hidden="true"><ArrowIcon /></span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </NordesteShell>
  );
}
