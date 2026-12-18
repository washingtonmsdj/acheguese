import { describe, expect, it } from "vitest";
import type { PublicEvent } from "@/core/community-events";
import { mapCommunityEventToEvent } from "./eventAdapters";
import {
  buildCommunityEventInput,
  buildEventsOrganizerFormData,
  getEventsOrganizerValidationIssues,
} from "../pages/EventsOrganizerForm.model";

const base: PublicEvent = {
  id: "event-1",
  title: "Festa do bairro",
  description: "Descricao",
  date: "2027-03-10T14:00:00.000Z",
  location: "Praca central",
  organizer_profile_id: "organizer-1",
  category: "cultural",
  current_participants: 0,
  max_participants: 40,
  status: "upcoming",
  created_at: "2027-01-01T00:00:00.000Z",
  updated_at: "2027-01-01T00:00:00.000Z",
};

describe("onda302b — gratuito só com evidência explícita (adapter)", () => {
  it("is_free e preço ausentes não viram evento gratuito nem ingresso grátis", () => {
    const event = mapCommunityEventToEvent({ ...base, is_free: null, price: null });
    expect(event.is_free).toBe(false);
    expect(event.ticket_type).toBe("pago");
    expect(event.tickets[0].is_free).toBe(false);
  });

  it("is_free=false com preço 0/ausente continua pago", () => {
    expect(mapCommunityEventToEvent({ ...base, is_free: false, price: 0 }).is_free).toBe(false);
    expect(mapCommunityEventToEvent({ ...base, is_free: false, price: null }).tickets[0].is_free).toBe(false);
  });

  it("evidência explícita de gratuidade é preservada", () => {
    expect(mapCommunityEventToEvent({ ...base, is_free: true, price: null }).is_free).toBe(true);
    expect(mapCommunityEventToEvent({ ...base, is_free: null, price: 0 }).is_free).toBe(true);
    const paid = mapCommunityEventToEvent({ ...base, is_free: null, price: 25 });
    expect(paid.is_free).toBe(false);
    expect(paid.tickets[0].price).toBe(25);
  });
});

describe("onda302b — editar evento pago não o converte em gratuito", () => {
  it("formulário de edição preserva is_free=false e o preço gravado", () => {
    const form = buildEventsOrganizerFormData({
      title: "Show",
      is_free: false,
      price: 25,
      tickets: [{ price: 25 }],
    });
    expect(form.isFree).toBe(false);
    expect(form.ticketPrice).toBe(25);
    const input = buildCommunityEventInput(form);
    expect(input.is_free).toBe(false);
    expect(input.price).toBe(25);
  });

  it("edição sem evidência de gratuidade exige preço ou troca explícita", () => {
    const form = buildEventsOrganizerFormData({ title: "Show", price: null, tickets: [{ price: 0 }] });
    expect(form.isFree).toBe(false);
    expect(getEventsOrganizerValidationIssues(form).map((i) => i.field)).toContain("ticketPrice");
  });

  it("criação continua nascendo gratuita e edição gratuita é preservada", () => {
    expect(buildEventsOrganizerFormData(null).isFree).toBe(true);
    expect(buildEventsOrganizerFormData({ is_free: true }).isFree).toBe(true);
  });
});
