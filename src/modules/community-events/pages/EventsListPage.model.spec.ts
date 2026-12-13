import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  filterAndSortEvents,
  getActiveFiltersCount,
  getEventsListStats,
  paginateEvents,
  type EventsListFilters,
} from './EventsListPage.model';
import type { Event } from '../types';

const baseFilters: EventsListFilters = {
  category: 'todos',
  dateFilter: 'todos',
  typeFilter: 'todos',
  priceFilter: 'todos',
  search: '',
  sortBy: 'data-asc',
};

function makeEvent(overrides: Partial<Event>): Event {
  return {
    id: 'e1',
    title: 'Festa da Música',
    description: 'Show no bairro',
    category: 'cultural',
    status: 'publicado',
    start_date: '2026-12-12T19:00:00',
    is_free: true,
    tickets: [],
    participants_count: 0,
    location: { type: 'physical', neighborhood: 'São Caetano', city: 'Salvador', venue_name: 'Praça Central' },
    ...overrides,
  } as Event;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('filterAndSortEvents — busca', () => {
  it('acha sem acento e com vários termos de campos diferentes', () => {
    const events = [makeEvent({}), makeEvent({ id: 'e2', title: 'Feira de artesanato', description: 'Produtos locais' })];
    const result = filterAndSortEvents(events, { ...baseFilters, search: 'musica sao caetano' });
    expect(result.map((event) => event.id)).toEqual(['e1']);
  });

  it('termo inexistente devolve vazio, não inventa evento', () => {
    expect(filterAndSortEvents([makeEvent({})], { ...baseFilters, search: 'xyz-inexistente' })).toEqual([]);
  });
});

describe('filterAndSortEvents — filtro de data', () => {
  it('hoje inclui evento multidia começado ontem e ainda em andamento', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T10:00:00'));
    const festival = makeEvent({ id: 'fest', start_date: '2026-12-11T18:00:00', end_date: '2026-12-13T23:00:00' });
    const ontem = makeEvent({ id: 'ontem', start_date: '2026-12-11T18:00:00', end_date: '2026-12-11T22:00:00' });
    const result = filterAndSortEvents([festival, ontem], { ...baseFilters, dateFilter: 'hoje' });
    expect(result.map((event) => event.id)).toEqual(['fest']);
  });

  it('mes não mostra evento já passado do mês', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T10:00:00'));
    const passado = makeEvent({ id: 'passado', start_date: '2026-12-02T19:00:00' });
    const futuro = makeEvent({ id: 'futuro', start_date: '2026-12-20T19:00:00' });
    const result = filterAndSortEvents([passado, futuro], { ...baseFilters, dateFilter: 'mes' });
    expect(result.map((event) => event.id)).toEqual(['futuro']);
  });

  it('semana cobre o sétimo dia inteiro e exclui data inválida', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T10:00:00'));
    const setimoDia = makeEvent({ id: 'd7', start_date: '2026-12-19T20:00:00' });
    const invalido = makeEvent({ id: 'inv', start_date: 'nao-e-data' });
    const result = filterAndSortEvents([setimoDia, invalido], { ...baseFilters, dateFilter: 'semana' });
    expect(result.map((event) => event.id)).toEqual(['d7']);
  });

  it('ordenação por data joga data inválida pro fim nas duas direções', () => {
    const invalido = makeEvent({ id: 'inv', start_date: 'nao-e-data' });
    const valido = makeEvent({ id: 'ok', start_date: '2026-12-20T19:00:00' });
    expect(filterAndSortEvents([invalido, valido], baseFilters).map((e) => e.id)).toEqual(['ok', 'inv']);
    expect(
      filterAndSortEvents([invalido, valido], { ...baseFilters, sortBy: 'data-desc' }).map((e) => e.id),
    ).toEqual(['ok', 'inv']);
  });
});

describe('getEventsListStats — próximos é data, não status', () => {
  it('publicado passado não conta, em andamento conta, inválido/cancelado não', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T10:00:00'));
    const events = [
      makeEvent({ id: 'passado', start_date: '2026-12-01T19:00:00', participants_count: 10 }),
      makeEvent({ id: 'andamento', status: 'em_andamento', start_date: '2026-12-11T18:00:00', end_date: '2026-12-13T23:00:00', participants_count: 5 }),
      makeEvent({ id: 'futuro', start_date: '2026-12-20T19:00:00', participants_count: Number.NaN }),
      makeEvent({ id: 'cancelado', status: 'cancelado', start_date: '2026-12-20T19:00:00', participants_count: -3 }),
      makeEvent({ id: 'invalido', start_date: 'nao-e-data', participants_count: 2.9 }),
    ];
    expect(getEventsListStats(events)).toEqual({ total: 5, upcoming: 2, participants: 17 });
  });
});

describe('ordenação preço/popularidade com dado sujo', () => {
  it('pago sem ingresso válido vai pro fim, não ordena como grátis', () => {
    const semPreco = makeEvent({ id: 'sem-preco', is_free: false, tickets: [] });
    const gratis = makeEvent({ id: 'gratis', is_free: true });
    const pago = makeEvent({ id: 'pago', is_free: false, tickets: [{ price: 30 }] as Event['tickets'] });
    const lixo = makeEvent({ id: 'lixo', is_free: false, tickets: [{ price: Number.NaN }, { price: -5 }] as Event['tickets'] });
    const asc = filterAndSortEvents([semPreco, pago, lixo, gratis], { ...baseFilters, sortBy: 'preco-asc' });
    expect(asc.slice(0, 2).map((e) => e.id)).toEqual(['gratis', 'pago']);
    expect(asc.slice(2).map((e) => e.id).sort()).toEqual(['lixo', 'sem-preco']);
    const desc = filterAndSortEvents([semPreco, gratis, pago], { ...baseFilters, sortBy: 'preco-desc' });
    expect(desc.map((e) => e.id)).toEqual(['pago', 'gratis', 'sem-preco']);
  });

  it('popularidade com NaN/negativo não quebra a ordem', () => {
    const events = [
      makeEvent({ id: 'nan', participants_count: Number.NaN }),
      makeEvent({ id: 'top', participants_count: 50 }),
      makeEvent({ id: 'neg', participants_count: -1 }),
    ];
    const result = filterAndSortEvents(events, { ...baseFilters, sortBy: 'popularidade' });
    expect(result[0].id).toBe('top');
  });
});

describe('paginateEvents / filtros ativos', () => {
  it('página fora do intervalo volta pra última, nunca lista vazia com resultado', () => {
    const events = [makeEvent({ id: 'a' }), makeEvent({ id: 'b' }), makeEvent({ id: 'c' })];
    expect(paginateEvents(events, 99, 2).map((e) => e.id)).toEqual(['c']);
    expect(paginateEvents(events, 0, 2).map((e) => e.id)).toEqual(['a', 'b']);
    expect(paginateEvents(events, Number.NaN, 0).map((e) => e.id)).toEqual(['a']);
  });

  it('busca só com espaços não conta como filtro ativo', () => {
    expect(getActiveFiltersCount({ category: 'todos', dateFilter: 'todos', typeFilter: 'todos', priceFilter: 'todos', search: '   ' })).toBe(0);
  });
});
