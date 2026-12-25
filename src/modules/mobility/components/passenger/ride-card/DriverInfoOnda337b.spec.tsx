import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../EmergencyButton", () => ({
  EmergencyButton: () => null,
}));
vi.mock("../../ShareRideButton", () => ({
  ShareRideButton: () => null,
}));

import { DriverInfo } from "./DriverInfo";
import {
  normalizeDriverRating,
  parseDriverRatingOrNull,
} from "@/core/mobility/services/driverRating";
import {
  normalizeRideCount,
  parseRideCountOrNull,
} from "@/core/mobility/services/driverCount";

function renderDriver(rating: unknown, totalRides: unknown) {
  return render(
    <DriverInfo
      driver={
        {
          name: "Ana",
          vehicle_model: "Onix",
          vehicle_plate: "ABC1D23",
          rating,
          total_rides: totalRides,
        } as never
      }
      ride={{} as never}
      shouldShowMapOption={false}
      showMap={false}
      onContact={() => {}}
      onToggleMap={() => {}}
    />,
  );
}

describe("DriverInfo reputacao fail-closed (onda337b)", () => {
  it("nota fora de 0-5 nao e exibida como reputacao", () => {
    for (const bad of [99, -2, Number.NaN, Number.POSITIVE_INFINITY, "x"]) {
      const { container, unmount } = renderDriver(bad, 10);
      expect(container.textContent).not.toContain("99.0");
      expect(container.textContent).not.toContain("-2.0");
      expect(container.textContent).not.toContain("NaN");
      expect(container.textContent).not.toContain("corridas)");
      unmount();
    }
  });

  it("contagem fracionaria/negativa nao vira total de corridas", () => {
    for (const bad of [2.5, -1, Number.NaN, 2 ** 60]) {
      const { container, unmount } = renderDriver(4.8, bad);
      expect(screen.getByText("4.8")).toBeTruthy();
      expect(container.textContent).not.toContain("corridas)");
      unmount();
    }
  });

  it("nota e contagem validas (incl. zero) continuam exibidas", () => {
    const { container } = renderDriver(0, 0);
    expect(screen.getByText("0.0")).toBeTruthy();
    expect(container.textContent).toContain("(0 corridas)");
  });

  it("juizes SSOT: invalido null, normalize preserva contrato 0", () => {
    expect(parseDriverRatingOrNull(5)).toBe(5);
    expect(parseDriverRatingOrNull("4.5")).toBe(4.5);
    expect(parseDriverRatingOrNull(5.1)).toBeNull();
    expect(parseDriverRatingOrNull(null)).toBeNull();
    expect(normalizeDriverRating(99)).toBe(0);
    expect(normalizeDriverRating(4.5)).toBe(4.5);
    expect(parseRideCountOrNull(7)).toBe(7);
    expect(parseRideCountOrNull(2.5)).toBeNull();
    expect(parseRideCountOrNull(2 ** 60)).toBeNull();
    expect(normalizeRideCount(-3)).toBe(0);
    expect(normalizeRideCount(7)).toBe(7);
  });
});
