import {
  Building2,
  CalendarDays,
  Drum,
  GraduationCap,
  Store,
  UsersRound,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";

import { HouseRoof } from "@/core/community-feed/components/HouseRoof";
import { houseHeight } from "@/core/community-feed/components/houseHeight";
import { AREA_SUBJECT, areaPath, type AreaSlug } from "./nordeste/areas";
import {
  SERVICE_PLACES_COUNT,
  VERIFIED_BUSINESSES_COUNT,
} from "./nordeste/directoryUtils";
import { useAgendaEvents } from "./nordeste/useAgendaEvents";
import { TOTAL_COMPLEXO } from "./nordeste/populationData";
import { BUSINESSES, PLACES } from "./nordeste/territoryContent";

interface House {
  area: AreaSlug;
  label: string;
  icon: LucideIcon;
  /** Número real da área; sem número, a casa mostra só o nome. */
  count?: string;
  /** Como o leitor de tela lê a casa inteira. */
  spoken: string;
}

const FOOD_COUNT = BUSINESSES.filter((b) => b.group === "comer").length;
const OPPORTUNITY_COUNT = PLACES.filter((p) => p.opportunity).length;
const PEOPLE = `${Math.round(TOTAL_COMPLEXO / 1000)} mil`;

function houses(events: number): House[] {
  return [
    {
      area: "comercio",
      label: "Comércio",
      icon: Store,
      count: String(VERIFIED_BUSINESSES_COUNT),
      spoken: `Comércio: ${VERIFIED_BUSINESSES_COUNT} empresas`,
    },
    {
      area: "gastronomia",
      label: "Comer",
      icon: UtensilsCrossed,
      count: String(FOOD_COUNT),
      spoken: `Comer: ${FOOD_COUNT} lugares`,
    },
    {
      area: "servicos",
      label: "Serviços",
      icon: Building2,
      count: String(SERVICE_PLACES_COUNT),
      spoken: `Serviços: ${SERVICE_PLACES_COUNT} lugares`,
    },
    {
      area: "agenda",
      label: "Agenda",
      icon: CalendarDays,
      count: events > 0 ? String(events) : undefined,
      spoken: events > 0 ? `Agenda: ${events} ${events === 1 ? "evento" : "eventos"}` : "Agenda",
    },
    {
      area: "oportunidades",
      label: "Cursos",
      icon: GraduationCap,
      count: OPPORTUNITY_COUNT > 0 ? String(OPPORTUNITY_COUNT) : undefined,
      spoken: `Cursos e programas: ${OPPORTUNITY_COUNT}`,
    },
    { area: "cultura", label: "Cultura", icon: Drum, spoken: "Cultura" },
    {
      area: "populacao",
      label: "Moradores",
      icon: UsersRound,
      count: PEOPLE,
      spoken: `Moradores: cerca de ${PEOPLE}`,
    },
  ];
}

/** O morro do início: cada área do Complexo é uma casa, com a cor dela e o número real. */
export function ComplexHill() {
  // Carregando ou com erro, a casa da agenda mostra só o nome.
  const { data: agenda } = useAgendaEvents();
  return (
    <nav className="nh-hill community-hill" aria-labelledby="nh-hill-title">
      <h2 id="nh-hill-title">O que tem no Complexo</h2>
      <ul className="community-hill__street">
        {houses(agenda?.length ?? 0).map(({ area, label, icon: Icon, count, spoken }, index) => (
          <li key={area}>
            <Link
              to={areaPath(area)}
              aria-label={spoken}
              className="community-house community-type"
              data-subject={AREA_SUBJECT[area]}
              style={{ height: houseHeight(index) }}
            >
              <HouseRoof index={index} />
              <span className="community-house__window" aria-hidden="true">
                <Icon />
              </span>
              {count ? <strong>{count}</strong> : null}
              <span className="nh-hill-label">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
