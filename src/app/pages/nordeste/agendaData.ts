/** Agenda do território (dados). Fonte: space Achegue-se, exportado em 10/12/2026. */
export type AgendaItem = {
  id: string;
  date: string; // AAAA-MM-DD
  tag: string;
  title: string;
  place?: string;
  note?: string;
};

export const AGENDA: AgendaItem[] = [
  {
    id: "copa-favela-2026-final",
    date: "2026-12-12",
    tag: "Esporte",
    title: "Final da Copa da Favela 2026: Natureza F.C. x FCB",
    place: "Campo do Natureza",
  },
  {
    id: "quabales-encerramento-2026",
    date: "2026-12-17",
    tag: "Cultura",
    title: "Encerramento Quabales 2026",
    note: "Instituto Quabales, polo cultural do Complexo.",
  },
];

export const CARNAVAL_NOTE = {
  title: "Carnaval 2027 do Nordeste de Amaralina",
  text: "Tema de 2027: 60 anos da Tropicália, anunciado em 27/11/2026. O Carnaval do bairro acontece no Circuito Mestre Bimba.",
};

export function todayIso(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Eventos de hoje em diante, em ordem de data. */
export function upcomingAgenda(today: string = todayIso()): AgendaItem[] {
  return AGENDA.filter((i) => i.date >= today).sort((x, y) => x.date.localeCompare(y.date));
}

/** Dias inteiros entre hoje e a data (AAAA-MM-DD), no fuso do aparelho. */
export function daysUntil(iso: string, now: Date = new Date()): number {
  const [y, m, d] = iso.split("-").map(Number);
  const target = new Date(y, m - 1, d).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((target - today) / 86400000);
}
