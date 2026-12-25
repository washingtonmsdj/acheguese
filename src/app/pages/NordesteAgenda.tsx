/**
 * Agenda do território: eventos reais publicados na tabela `events`
 * (admin/organizadores), lidos via useAgendaEvents. Sem item fixo no
 * cliente: carregando, erro (com retry) e vazio são estados distintos
 * e honestos — erro nunca é apresentado como "nenhum evento".
 */
import type { PublicEvent } from "@/core/community-events/types";
import { useAgendaEvents } from "./nordeste/useAgendaEvents";
import { AREA_SUBJECT, areaPath } from "./nordeste/areas";
import { SeeAll } from "./NordesteUi";

const SP = "America/Sao_Paulo";

function formatDate(iso: string): { day: string; month: string; weekday: string; time: string } {
  const date = new Date(iso);
  return {
    day: date.toLocaleDateString("pt-BR", { day: "2-digit", timeZone: SP }),
    month: date
      .toLocaleDateString("pt-BR", { month: "short", timeZone: SP })
      .replace(".", ""),
    weekday: date.toLocaleDateString("pt-BR", { weekday: "long", timeZone: SP }),
    time: date.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: SP,
    }),
  };
}

function categoryLabel(category: string): string {
  const trimmed = category.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() + trimmed.slice(1) : "Evento";
}

function AgendaCard({ event }: { event: PublicEvent }) {
  const f = formatDate(event.date);
  const place = event.venue_name?.trim() || event.location?.trim();
  const neighborhood = event.neighborhood?.trim();
  return (
    <li className="nh-card nh-card--agenda">
      <time className="nh-agenda-date" dateTime={event.date}>
        <span className="nh-agenda-day">{f.day}</span>
        <span className="nh-agenda-month">{f.month}</span>
      </time>
      <div className="nh-agenda-body">
        <div className="nh-card-meta">
          <span className="nh-opp-badge">{categoryLabel(event.category)}</span>
          <span className="nh-agenda-weekday">
            {f.weekday} · {f.time}
          </span>
        </div>
        <h3 className="nh-card-title">{event.title}</h3>
        {place ? <p className="nh-card-addr">{place}</p> : null}
        {neighborhood && neighborhood !== place ? (
          <p className="nh-card-addr">{neighborhood}</p>
        ) : null}
      </div>
    </li>
  );
}

export function AgendaSection({ preview = false }: { preview?: boolean }) {
  const { data: items, isPending, isError, refetch, isFetching } =
    useAgendaEvents();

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
        {isPending ? (
          <p className="nh-empty" role="status">
            Carregando a agenda…
          </p>
        ) : isError ? (
          <div className="nh-empty" role="alert">
            <p>Não foi possível carregar a agenda agora.</p>
            <button
              type="button"
              className="nh-agenda-retry"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              Tentar de novo
            </button>
          </div>
        ) : items.length === 0 ? (
          <p className="nh-empty" role="status">
            Nenhum evento com data confirmada no Complexo por enquanto. Quando a
            organização publicar um evento, ele aparece aqui.
          </p>
        ) : (
          <ul className="nh-card-grid nh-card-grid--agenda">
            {items.map((event) => (
              <AgendaCard key={event.id} event={event} />
            ))}
          </ul>
        )}
        {preview ? <SeeAll to={areaPath("agenda")}>Abrir a agenda do bairro</SeeAll> : null}
      </div>
    </section>
  );
}
