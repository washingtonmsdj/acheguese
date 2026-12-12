import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { areaPath, type AreaSlug } from "./nordeste/areas";
import { daysUntil, upcomingAgenda } from "./nordeste/agendaData";
import { SERVICE_PLACES_COUNT, VERIFIED_BUSINESSES_COUNT } from "./nordeste/directoryUtils";
import { TOTAL_COMPLEXO } from "./nordeste/populationData";
import { BUSINESSES } from "./nordeste/territoryContent";

/**
 * Hub "Explore o Complexo": blocos grandes que levam às seções da página,
 * com números vivos tirados dos mesmos dados das seções.
 */
const nf = new Intl.NumberFormat("pt-BR");
const FOOD_COUNT = BUSINESSES.filter((b) => b.group === "comer").length;

function whenLabel(days: number): string {
  if (days <= 0) return "Hoje";
  if (days === 1) return "Amanhã";
  return `Em ${days} dias`;
}

function weekdayDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "short" }).replace(".", "");
}

const Arrow = () => (
  <svg className="nh-bento-arrow" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 17 17 7M9 7h8v8" />
  </svg>
);

function Tile({ area, className, eyebrow, children }: { area: AreaSlug; className: string; eyebrow: string; children: ReactNode }) {
  return (
    <Link to={areaPath(area)} className={`nh-bento-tile ${className}`}>
      <span className="nh-bento-eyebrow">{eyebrow}</span>
      {children}
      <Arrow />
    </Link>
  );
}

export function ExploreSection() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(t);
  }, []);
  const next = upcomingAgenda()[0];
  const days = next ? daysUntil(next.date, now) : null;

  return (
    <section id="explorar" className="nh-section nh-explore" aria-labelledby="nh-explore-title">
      <div className="nh-container">
        <div className="nh-section-head nh-explore-head">
          <p className="nh-eyebrow">Explore o Complexo</p>
          <h2 id="nh-explore-title">Tudo do bairro, num toque</h2>
        </div>

        <div className="nh-bento">
          <Tile area="comercio" className="nh-bento--commerce" eyebrow="Comércio local">
            <span className="nh-bento-number">{VERIFIED_BUSINESSES_COUNT}</span>
            <span className="nh-bento-title">empresas verificadas</span>
            <span className="nh-bento-text">Lojas, mercados, saúde, beleza e serviços com contato conferido.</span>
          </Tile>

          <Tile area="gastronomia" className="nh-bento--food" eyebrow="Gastronomia">
            <span className="nh-bento-number">{FOOD_COUNT}</span>
            <span className="nh-bento-title">lugares para comer</span>
          </Tile>

          <Tile area="servicos" className="nh-bento--services" eyebrow="Utilidade pública">
            <span className="nh-bento-number">{SERVICE_PLACES_COUNT}</span>
            <span className="nh-bento-title">serviços e espaços</span>
          </Tile>

          <Tile area="agenda" className="nh-bento--agenda" eyebrow="Próximo no bairro">
            {next && days !== null ? (
              <>
                <span className="nh-bento-live">
                  <span className="nh-bento-pulse" aria-hidden="true" />
                  {whenLabel(days)}
                </span>
                <span className="nh-bento-title nh-bento-title--lg">{next.title}</span>
                <span className="nh-bento-text">
                  {weekdayDate(next.date)}
                  {next.place ? ` · ${next.place}` : ""}
                </span>
              </>
            ) : (
              <span className="nh-bento-title nh-bento-title--lg">Veja a agenda do Complexo</span>
            )}
          </Tile>

          <Tile area="cultura" className="nh-bento--culture" eyebrow="Cultura">
            <span className="nh-bento-title nh-bento-title--lg">Circuito Mestre Bimba</span>
            <span className="nh-bento-text">O Carnaval de bairro no circuito oficial de Salvador, e a linha do tempo do Complexo.</span>
          </Tile>

          <Tile area="populacao" className="nh-bento--people" eyebrow="Quem vive aqui">
            <span className="nh-bento-number">{nf.format(TOTAL_COMPLEXO)}</span>
            <span className="nh-bento-title">moradores (Censo 2022)</span>
          </Tile>
        </div>
      </div>
    </section>
  );
}
