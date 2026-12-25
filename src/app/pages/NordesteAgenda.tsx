/**
 * Agenda do território: só itens com data confirmada.
 * Fonte: space Achegue-se, exportado em 10/12/2026 (curadoria do Muse).
 * Itens com data já passada saem da tela sozinhos.
 */
import { CARNAVAL_NOTE, upcomingAgenda } from "./nordeste/agendaData";
import { AREA_SUBJECT, areaPath } from "./nordeste/areas";
import { SeeAll } from "./NordesteUi";
function formatDate(iso: string): { day: string; month: string; weekday: string } {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return {
    day: String(d).padStart(2, "0"),
    month: date.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
    weekday: date.toLocaleDateString("pt-BR", { weekday: "long" }),
  };
}

export function AgendaSection({ preview = false }: { preview?: boolean }) {
  const items = upcomingAgenda();

  return (
    <section id="agenda" className="nh-section nh-agenda community-subject" data-subject={AREA_SUBJECT.agenda} aria-labelledby="nh-agenda-title">
      <div className="nh-container">
        <div className="nh-section-head">
          <h2 id="nh-agenda-title">O que vem aí no bairro</h2>
          <p className="nh-section-lead">
            Datas confirmadas do território. Confira horário e local direto com a
            organização antes de ir.
          </p>
        </div>
        <ul className="nh-card-grid nh-card-grid--agenda">
          {items.map((i) => {
            const f = formatDate(i.date);
            return (
              <li key={i.id} className="nh-card nh-card--agenda">
                <time className="nh-agenda-date" dateTime={i.date}>
                  <span className="nh-agenda-day">{f.day}</span>
                  <span className="nh-agenda-month">{f.month}</span>
                </time>
                <div className="nh-agenda-body">
                  <div className="nh-card-meta">
                    <span className="nh-opp-badge">{i.tag}</span>
                    <span className="nh-agenda-weekday">{f.weekday}</span>
                  </div>
                  <h3 className="nh-card-title">{i.title}</h3>
                  {i.place ? <p className="nh-card-addr">{i.place}</p> : null}
                  {i.note ? <p className="nh-card-addr">{i.note}</p> : null}
                </div>
              </li>
            );
          })}
          <li className="nh-card nh-card--agenda nh-card--highlight">
            <div className="nh-agenda-body">
              <div className="nh-card-meta">
                <span className="nh-opp-badge">Em destaque</span>
              </div>
              <h3 className="nh-card-title">{CARNAVAL_NOTE.title}</h3>
              <p className="nh-card-addr">{CARNAVAL_NOTE.text}</p>
            </div>
          </li>
        </ul>
        {preview ? <SeeAll to={areaPath("agenda")}>Abrir a agenda do bairro</SeeAll> : null}
      </div>
    </section>
  );
}
