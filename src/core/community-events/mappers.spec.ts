import { describe, expect, it } from "vitest";
import {
  mapEventParticipantRow,
  mapEventRow,
  toValidDateString,
  type EventRowWithLegacyCity,
} from "./mappers";
import { mapEventReview } from "./services/EventEngagementService";
import {
  clampEventLimit,
  resolveEventSort,
  sanitizeEventCount,
} from "./services/EventReadService";

function row(overrides: Record<string, unknown> = {}): EventRowWithLegacyCity {
  return {
    id: "e1", title: "  Festa  ", description: "  desc ", date: "2026-12-20T10:00:00Z",
    end_date: null, event_date: null, location: "  Praça ", location_id: null,
    organizer_profile_id: "p1", category: "  ", image_url: "  ", subtitle: null,
    tags: [" Música ", "música", "", 42], duration_minutes: -30, timezone: " America/Bahia ",
    location_type: "physical", venue_name: null, address: null, neighborhood: null,
    city: " Salvador ", state: null, zipcode: null, online_url: null, online_platform: null,
    location_instructions: null, is_free: "sim", price: -10, waitlist_enabled: true,
    requirements: [" RG ", "rg"], what_to_bring: [], age_restriction: null, dress_code: null,
    accessibility_info: null, banner_image_url: null, video_url: null, gallery: null,
    schedule: null, faq: null, meta_title: null, meta_description: null, meta_keywords: null,
    features: null, organizer_contact: null, published_at: null, max_participants: 0,
    current_participants: -3.7, status: "under_review", created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z", latitude: 999, longitude: -38.5,
    coordinate_source: "exact", ...overrides,
  } as unknown as EventRowWithLegacyCity;
}

describe("mapEventRow casts", () => {
  it("status fora do contrato não vira público ativo e campos são saneados", () => {
    const event = mapEventRow(row());
    expect(event.status).toBe("unknown");
    expect(event.title).toBe("Festa");
    expect(event.category).toBe("comunitario");
    expect(event.image_url).toBeNull();
    expect(event.tags).toEqual(["Música"]);
    expect(event.requirements).toEqual(["RG"]);
    expect(event.what_to_bring).toBeNull();
    expect(event.duration_minutes).toBeNull();
    expect(event.price).toBeNull();
    expect(event.is_free).toBeNull();
    expect(event.max_participants).toBeNull();
    expect(event.current_participants).toBe(0);
    expect(event.latitude).toBeNull();
    expect(event.longitude).toBe(-38.5);
    expect(event.city).toBe("Salvador");
  });

  it("valores válidos são preservados", () => {
    const event = mapEventRow(row({
      status: "upcoming", category: "cultura", price: 25.5, duration_minutes: 90.9,
      max_participants: 100.8, current_participants: 12.9, latitude: -12.97, is_free: false,
    }));
    expect(event).toMatchObject({
      status: "upcoming", category: "cultura", price: 25.5, duration_minutes: 90,
      max_participants: 100, current_participants: 12, latitude: -12.97, is_free: false,
    });
  });
});

describe("EventReadService query guards", () => {
  it("limite, contagem e ordenação de runtime são saneados", () => {
    expect(clampEventLimit(-5, 20)).toBe(1);
    expect(clampEventLimit(99999, 20)).toBe(200);
    expect(clampEventLimit(Number.NaN, 20)).toBe(20);
    expect(sanitizeEventCount(-2)).toBe(0);
    expect(sanitizeEventCount(7.9)).toBe(7);
    expect(resolveEventSort({ sortBy: "title;drop" as never, sortOrder: "desc" }))
      .toEqual({ sortBy: "date", ascending: false });
    expect(resolveEventSort({ sortBy: "created_at" }))
      .toEqual({ sortBy: "created_at", ascending: true });
  });
});

describe("mappers onda7 fail-closed", () => {
  it("data de início inválida derruba status ativo e fim inválido/invertido vira null", () => {
    const bad = mapEventRow(row({ status: "upcoming", date: "não-é-data", end_date: "2026-12-21T10:00:00Z" }));
    expect(bad.date).toBe("");
    expect(bad.status).toBe("completed");
    expect(bad.end_date).toBeNull();
    const inverted = mapEventRow(row({
      status: "ongoing", date: "2026-12-20T10:00:00Z", end_date: "2026-12-19T10:00:00Z",
      event_date: "lixo", published_at: "  ", created_at: "x", updated_at: null,
    }));
    expect(inverted.end_date).toBeNull();
    expect(inverted.event_date).toBeNull();
    expect(inverted.published_at).toBeNull();
    expect(inverted.created_at).toBe("");
    expect(inverted.updated_at).toBe("");
    expect(mapEventRow(row({ status: " Upcoming " })).status).toBe("upcoming");
    expect(toValidDateString(" 2026-12-20T10:00:00Z ")).toBe("2026-12-20T10:00:00Z");
    expect(toValidDateString(42)).toBeNull();
  });

  it("participantes atuais não passam do teto válido", () => {
    const event = mapEventRow(row({ max_participants: 10, current_participants: 99 }));
    expect(event.current_participants).toBe(10);
  });

  it("review não-ativa some; rating/helpful/data/verified saneados", () => {
    const base = {
      id: "r1", event_id: "e1", reviewer_profile_id: "p1", rating: 9,
      comment: "  ótimo evento  ", helpful_count: -2.7, created_at: "lixo",
      status: "active",
      profiles: [{ display_name: "  Ana ", name: null, avatar_url: "  ", verified: "sim" }],
    } as never;
    expect(mapEventReview(base)).toMatchObject({
      rating: 5, helpful: 0, date: "", verified: false, userName: "Ana",
      userAvatar: null, comment: "ótimo evento",
    });
    expect(mapEventReview({ ...(base as object), status: "hidden" } as never)).toBeNull();
    expect(mapEventReview({ ...(base as object), status: "desconhecido" } as never)).toBeNull();
    expect(mapEventReview({ ...(base as object), rating: Number.NaN } as never)?.rating).toBe(1);
  });

  it("participante sem profile_id é descartado; datas inválidas não fingem check-in", () => {
    expect(mapEventParticipantRow({ profile_id: "  ", joined_at: "2026-12-01T00:00:00Z" })).toBeNull();
    expect(mapEventParticipantRow(null)).toBeNull();
    expect(mapEventParticipantRow({
      profile_id: " p1 ", joined_at: "lixo", checked_in_at: "também-lixo",
      profiles: [{ id: "", name: "  Bia ", avatar_url: " " }],
    })).toEqual({
      profile_id: "p1", joined_at: "", checked_in_at: null,
      profiles: { id: "p1", name: "Bia", avatar_url: null },
    });
  });
});
