import { describe, expect, it } from "vitest";
import {
  filterOrganizerEvents,
  getOrganizerDashboardStats,
  getOrganizerEventStatusBadge,
} from "./EventsOrganizerDashboard.model";
import type { Event, EventStatus } from "../types";

/**
 * T3 (#50): painel do organizador só enxerga os eventos dele
 * (carga por getEventsByOrganizerProfile); aqui trava filtro,
 * estatísticas e badge de cada status, incluindo cancelado.
 */
function ev(title: string, status: EventStatus, participants = 0): Event {
  return { title, status, participants_count: participants } as Event;
}

const EVENTS = [
  ev("Festa da Rua", "publicado", 40),
  ev("Feira de Artesanato", "em_andamento", 25),
  ev("Show Cancelado", "cancelado", 10),
  ev("Oficina Antiga", "finalizado", 30),
  ev("Rascunho Secreto", "rascunho", 0),
];

describe("EventsOrganizerDashboard.model", () => {
  it("filtro 'all' sem busca devolve tudo do organizador", () => {
    expect(filterOrganizerEvents(EVENTS, "", "all")).toHaveLength(5);
  });

  it("busca por título ignora caixa", () => {
    expect(
      filterOrganizerEvents(EVENTS, "festa", "all").map((e) => e.title),
    ).toEqual(["Festa da Rua"]);
  });

  it("filtro de status isola cancelado e rascunho", () => {
    expect(
      filterOrganizerEvents(EVENTS, "", "cancelado").map((e) => e.title),
    ).toEqual(["Show Cancelado"]);
    expect(
      filterOrganizerEvents(EVENTS, "", "rascunho").map((e) => e.title),
    ).toEqual(["Rascunho Secreto"]);
  });

  it("busca e status combinam (AND), sem vazar outro status", () => {
    expect(filterOrganizerEvents(EVENTS, "show", "publicado")).toEqual([]);
    expect(
      filterOrganizerEvents(EVENTS, "show", "cancelado"),
    ).toHaveLength(1);
  });

  it("estatísticas contam por status e somam participantes", () => {
    expect(getOrganizerDashboardStats(EVENTS)).toEqual({
      total: 5,
      published: 1,
      ongoing: 1,
      completed: 1,
      totalParticipants: 105,
    });
    expect(getOrganizerDashboardStats([])).toEqual({
      total: 0,
      published: 0,
      ongoing: 0,
      completed: 0,
      totalParticipants: 0,
    });
  });

  it("badge honesto para cada status, cancelado em vermelho", () => {
    expect(getOrganizerEventStatusBadge("publicado").label).toBe("Publicado");
    expect(getOrganizerEventStatusBadge("em_andamento").label).toBe(
      "Em Andamento",
    );
    expect(getOrganizerEventStatusBadge("finalizado").label).toBe(
      "Finalizado",
    );
    expect(getOrganizerEventStatusBadge("rascunho").label).toBe("Rascunho");
    const cancelado = getOrganizerEventStatusBadge("cancelado");
    expect(cancelado.label).toBe("Cancelado");
    expect(cancelado.className).toContain("red");
  });
});
