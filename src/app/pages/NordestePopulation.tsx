import { BUSINESSES, HOOD_LABELS, PLACES, type HoodSlug } from "./nordeste/territoryContent";
import { AREA_SUBJECT, areaPath } from "./nordeste/areas";
import { SeeAll } from "./NordesteUi";
import { POPULATION, SALVADOR_2022, SOURCE_LABEL, SOURCE_URL, TOTAL_COMPLEXO } from "./nordeste/populationData";

/**
 * População do Complexo e de cada bairro.
 * Fonte: CONDER (mapas.conder.ba.gov.br), camada CENSO_2022/censo_2022_bairros
 * (censo_2022_bairros_pessoas), campo POP_TOTAL, com dados do IBGE. Consulta direta.
 * O total do Complexo é a soma dos 4 bairros.
 */
const nf = new Intl.NumberFormat("pt-BR");

export function PopulationSection({ preview = false }: { preview?: boolean }) {
  const businessesBy = (h: HoodSlug) => BUSINESSES.filter((b) => b.hood === h).length;
  const placesBy = (h: HoodSlug) => PLACES.filter((p) => p.hood === h).length;

  return (
    <section id="populacao" className="nh-section nh-pop community-subject" data-subject={AREA_SUBJECT.populacao} aria-labelledby="nh-pop-title">
      <div className="nh-container">
        <div className="nh-section-head">
          <h2 id="nh-pop-title">O tamanho do Complexo</h2>
          <p className="nh-section-lead">
            Os números oficiais do Censo 2022 mostram a força do Complexo no mapa de Salvador.
          </p>
        </div>

        <div className="nh-pop-hero">
          <p className="nh-pop-total">{nf.format(TOTAL_COMPLEXO)}</p>
          <p className="nh-pop-total-label">
            moradores no Complexo do Nordeste de Amaralina, somando os 4 bairros (Censo 2022).
            Salvador tem {nf.format(SALVADOR_2022)} habitantes.
          </p>
        </div>

        {preview ? (
          <SeeAll to={areaPath("populacao")}>Ver a população de cada bairro</SeeAll>
        ) : (
          <>
        <ul className="nh-card-grid nh-card-grid--pop">
          {POPULATION.map((p) => (
            <li key={p.hood} className="nh-card nh-card--pop">
              <div className="nh-card-meta">
                <span className="nh-opp-badge">Censo 2022</span>
              </div>
              <h3 className="nh-card-title">{HOOD_LABELS[p.hood]}</h3>
              <p className="nh-pop-number">
                {nf.format(p.people)} <span>moradores</span>
              </p>
              {p.extra ? <p className="nh-card-addr">{p.extra}</p> : null}
              <ul className="nh-pop-counts" aria-label={`Cadastros verificados em ${HOOD_LABELS[p.hood]}`}>
                <li><strong>{businessesBy(p.hood)}</strong> empresas</li>
                <li><strong>{placesBy(p.hood)}</strong> serviços e espaços</li>
              </ul>
            </li>
          ))}
        </ul>

        <p className="nh-data-note">
          Fonte:{" "}
          <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="nh-pop-source" aria-label={`${SOURCE_LABEL} (abre em nova aba)`}>
            {SOURCE_LABEL}
          </a>
          , camada de bairros do Censo 2022, população total de cada bairro. Total do Complexo
          calculado pela soma dos quatro bairros.
        </p>
          </>
        )}
      </div>
    </section>
  );
}
