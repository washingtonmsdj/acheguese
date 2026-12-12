import { FOOD_ICONS } from "./nordeste/foodIcons";
import { foodKind, formatDistance, openStatus, placeDistance, walkingMinutes, type FoodPlace, type GeoPoint } from "./nordeste/foodCatalog";

/** Ícone de traço no padrão do site. */
export function Line({ d, size = 20 }: { d: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export function KindIcon({ category, size = 22 }: { category: string; size?: number }) {
  return <Line d={foodKind(category).icon} size={size} />;
}

export function DistanceBadge({ place, origin }: { place: FoodPlace; origin: GeoPoint | null }) {
  if (!origin) return null;
  const m = placeDistance(place, origin);
  if (m === null) return null;
  const walk = walkingMinutes(m);
  return (
    <span className="nh-fd-badge nh-fd-badge--dist" title={place.geo ? "Distância até o local" : "Distância aproximada até o centro do bairro"}>
      <Line d={FOOD_ICONS.walk} size={14} />
      {place.geo ? "" : "~"}
      {formatDistance(m)}
      {walk ? ` · ${walk} min` : ""}
    </span>
  );
}

export function OpenBadge({ place }: { place: FoodPlace }) {
  const status = openStatus(place.hours);
  if (status === "aberto") return <span className="nh-fd-badge nh-fd-badge--open"><span className="nh-fd-dot" />Aberto agora</span>;
  if (status === "fechado") return <span className="nh-fd-badge nh-fd-badge--closed"><span className="nh-fd-dot" />Fechado</span>;
  return <span className="nh-fd-badge nh-fd-badge--muted"><Line d={FOOD_ICONS.clock} size={14} />Horário não informado</span>;
}
