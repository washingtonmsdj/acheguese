import { describe, expect, it } from "vitest";

import { isEventCurrentOrFuture } from "./eventFreshness";
import { mapEventRow, type EventRowWithLegacyCity } from "./mappers";

function row(status: string | null): EventRowWithLegacyCity {
  return {
    id: "evt-1",
    title: "Festa",
    date: "2999-01-01T18:00:00.000Z",
    end_date: "2999-01-01T21:00:00.000Z",
    status,
  } as EventRowWithLegacyCity;
}

describe("mapEventRow status fail-closed", () => {
  it("keeps known statuses", () => {
    expect(mapEventRow(row("upcoming")).status).toBe("upcoming");
    expect(mapEventRow(row("cancelled")).status).toBe("cancelled");
  });

  it("maps unknown/null status to unknown, never upcoming, and never public", () => {
    for (const status of ["draft", "published", "lixo", null]) {
      const event = mapEventRow(row(status));
      expect(event.status).toBe("unknown");
      expect(isEventCurrentOrFuture(event)).toBe(false);
    }
  });
});
