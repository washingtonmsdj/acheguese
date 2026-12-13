import type { ResolvedTerritory } from '@/core/routing/hooks/useResolveTerritoryFromUrl';
import type { Event } from '../types';

export type ViewMode = 'grid' | 'list';
export type SortOption = 'data-asc' | 'data-desc' | 'popularidade' | 'preco-asc' | 'preco-desc' | 'alfabetica';

export type EventsListFilters = {
  category: string;
  dateFilter: string;
  typeFilter: string;
  priceFilter: string;
  search: string;
  sortBy: SortOption;
};

export type EventsListStats = {
  total: number;
  upcoming: number;
  participants: number;
};

export function filterAndSortEvents(events: Event[], filters: EventsListFilters): Event[] {
  const { category, dateFilter, typeFilter, priceFilter, search, sortBy } = filters;
  let filtered = [...events];

  if (category !== 'todos') {
    filtered = filtered.filter((event) => event.category === category);
  }

  if (dateFilter !== 'todos') {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const range = getDateFilterRange(dateFilter, today);
    if (range) {
      filtered = filtered.filter((event) => eventOverlapsRange(event, range.start, range.end));
    }
  }

  if (typeFilter !== 'todos') {
    filtered = filtered.filter((event) => event.location.type === typeFilter);
  }

  if (priceFilter === 'gratuito') {
    filtered = filtered.filter((event) => event.is_free);
  } else if (priceFilter === 'pago') {
    filtered = filtered.filter((event) => !event.is_free);
  }

  const terms = normalizeSearchText(search).split(' ').filter(Boolean);
  if (terms.length > 0) {
    filtered = filtered.filter((event) => {
      const haystack = normalizeSearchText([
        event.title,
        event.description,
        event.category,
        event.location.venue_name,
        event.location.neighborhood,
        event.location.city,
        ...(event.tags ?? []),
      ].filter(Boolean).join(' '));
      return terms.every((term) => haystack.includes(term));
    });
  }

  filtered.sort((a, b) => compareEvents(a, b, sortBy));
  return filtered;
}

export function paginateEvents(events: Event[], currentPage: number, itemsPerPage: number): Event[] {
  const perPage = Number.isFinite(itemsPerPage) && itemsPerPage >= 1 ? Math.floor(itemsPerPage) : 1;
  const totalPages = Math.max(1, Math.ceil(events.length / perPage));
  const page = Number.isFinite(currentPage)
    ? Math.min(Math.max(1, Math.floor(currentPage)), totalPages)
    : 1;
  const startIndex = (page - 1) * perPage;
  return events.slice(startIndex, startIndex + perPage);
}

export function getEventsListStats(events: Event[]): EventsListStats {
  const now = Date.now();
  return {
    total: events.length,
    // "Próximos" é data, não status: publicado já passado não conta e
    // em andamento conta. Data inválida não prova que é próximo.
    upcoming: events.filter((event) => {
      if (event.status !== 'publicado' && event.status !== 'em_andamento') return false;
      const startsAt = new Date(event.start_date).getTime();
      if (!Number.isFinite(startsAt)) return false;
      const rawEnd = event.end_date ? new Date(event.end_date).getTime() : NaN;
      const endsAt = Number.isFinite(rawEnd) && rawEnd >= startsAt ? rawEnd : startsAt;
      return endsAt >= now;
    }).length,
    participants: events.reduce(
      (acc, event) => acc + (Number.isFinite(event.participants_count) && event.participants_count > 0
        ? Math.floor(event.participants_count)
        : 0),
      0,
    ),
  };
}

export function getActiveFiltersCount(filters: Omit<EventsListFilters, 'sortBy'>): number {
  return [filters.category, filters.dateFilter, filters.typeFilter, filters.priceFilter].filter((value) => value !== 'todos').length +
    (filters.search.trim() ? 1 : 0);
}

export function getEventsListPageTitle(resolved?: ResolvedTerritory): string {
  if (!resolved) return 'Eventos Locais | Achegue-se';

  if (resolved.kind === 'location') {
    return `Eventos em ${resolved.location.name} | Achegue-se`;
  }

  return `Eventos - ${resolved.group.name} | Achegue-se`;
}

export function getEventsListPageDescription(resolved?: ResolvedTerritory): string {
  if (!resolved) return 'Descubra eventos incríveis na sua comunidade. Cultura, esporte, educação e muito mais!';

  if (resolved.kind === 'location') {
    return `Descubra eventos incríveis em ${resolved.location.name}. Cultura, esporte, educação e muito mais acontecendo na sua região!`;
  }

  return `Eventos do ${resolved.group.name}. Cultura, esporte, educação e muito mais acontecendo na comunidade!`;
}

function compareEvents(a: Event, b: Event, sortBy: SortOption): number {
  switch (sortBy) {
    case 'data-asc':
      return compareDates(a.start_date, b.start_date);
    case 'data-desc':
      return compareDatesDesc(a.start_date, b.start_date);
    case 'popularidade':
      return sanitizeCount(b.participants_count) - sanitizeCount(a.participants_count);
    case 'preco-asc':
      return comparePrices(getLowestTicketPrice(a), getLowestTicketPrice(b));
    case 'preco-desc': {
      const priceA = getHighestTicketPrice(a);
      const priceB = getHighestTicketPrice(b);
      if (priceA === null && priceB === null) return 0;
      if (priceA === null) return 1;
      if (priceB === null) return -1;
      return priceB - priceA;
    }
    case 'alfabetica':
      return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' });
    default:
      return 0;
  }
}

// Pago sem ingresso válido não é grátis: preço desconhecido (null) vai pro
// fim da ordenação nas duas direções, igual data inválida.
function getLowestTicketPrice(event: Event): number | null {
  if (event.is_free) return 0;
  const prices = validTicketPrices(event);
  return prices.length > 0 ? Math.min(...prices) : null;
}

function getHighestTicketPrice(event: Event): number | null {
  if (event.is_free) return 0;
  const prices = validTicketPrices(event);
  return prices.length > 0 ? Math.max(...prices) : null;
}

function validTicketPrices(event: Event): number[] {
  return (event.tickets ?? [])
    .map((ticket) => ticket.price)
    .filter((price) => Number.isFinite(price) && price >= 0);
}

function comparePrices(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

function sanitizeCount(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

// Busca sem acento/caixa: "musica sao" acha "Música em São..." (mesma regra
// das outras superfícies de busca do Achegue-se).
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Intervalo [start, end) do filtro de data. "mes" começa hoje (não mostra
// evento já passado do mês); "semana" cobre os próximos 7 dias inteiros.
function getDateFilterRange(dateFilter: string, today: Date): { start: Date; end: Date } | null {
  switch (dateFilter) {
    case 'hoje': {
      const end = new Date(today);
      end.setDate(end.getDate() + 1);
      return { start: today, end };
    }
    case 'semana': {
      const end = new Date(today);
      end.setDate(end.getDate() + 8);
      return { start: today, end };
    }
    case 'mes':
      return { start: today, end: new Date(today.getFullYear(), today.getMonth() + 1, 1) };
    case 'proximo-mes':
      return {
        start: new Date(today.getFullYear(), today.getMonth() + 1, 1),
        end: new Date(today.getFullYear(), today.getMonth() + 2, 1),
      };
    default:
      return null;
  }
}

// Evento multidia/em andamento conta se o intervalo dele cruza o filtro —
// antes só a data de início era comparada e festival começado ontem sumia
// do filtro "hoje". Data inválida nunca entra em filtro de data.
function eventOverlapsRange(event: Event, rangeStart: Date, rangeEnd: Date): boolean {
  const startsAt = new Date(event.start_date).getTime();
  if (!Number.isFinite(startsAt)) return false;
  const rawEnd = event.end_date ? new Date(event.end_date).getTime() : NaN;
  const endsAt = Number.isFinite(rawEnd) && rawEnd >= startsAt ? rawEnd : startsAt;
  return startsAt < rangeEnd.getTime() && endsAt >= rangeStart.getTime();
}

// Data inválida vai pro fim nas duas direções (NaN quebrava a ordenação).
function compareDates(a: string, b: string): number {
  const timeA = new Date(a).getTime();
  const timeB = new Date(b).getTime();
  if (!Number.isFinite(timeA) && !Number.isFinite(timeB)) return 0;
  if (!Number.isFinite(timeA)) return 1;
  if (!Number.isFinite(timeB)) return -1;
  return timeA - timeB;
}

function compareDatesDesc(a: string, b: string): number {
  const timeA = new Date(a).getTime();
  const timeB = new Date(b).getTime();
  if (!Number.isFinite(timeA) && !Number.isFinite(timeB)) return 0;
  if (!Number.isFinite(timeA)) return 1;
  if (!Number.isFinite(timeB)) return -1;
  return timeB - timeA;
}
