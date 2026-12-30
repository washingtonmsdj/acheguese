import { describe, expect, it } from "vitest";
import { formatDuration as formatRoute } from "@/core/routing/services/formatters";
import { formatDuration as formatMap } from "@/core/maps/types/routing";
import { formatDuration as formatRide } from "@/core/mobility/services/mobility.helpers";

describe("duração nunca mostra 60 minutos soltos", () => {
  it.each([formatRoute, formatMap])("em segundos", (format) => {
    expect(format(45)).toBe("45s");
    expect(format(90 * 60)).toBe("1h 30min");
    expect(format(3580)).toBe("1h");
    expect(format(7180)).toBe("2h");
  });

  it("em minutos", () => {
    expect(formatRide(45)).toBe("45 min");
    expect(formatRide(59.7)).toBe("1h");
    expect(formatRide(119.6)).toBe("2h");
    expect(formatRide(90)).toBe("1h 30min");
  });
});
