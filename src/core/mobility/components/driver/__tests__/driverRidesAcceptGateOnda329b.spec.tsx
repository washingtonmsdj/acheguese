import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: null }),
}));

import { DriverRidesList } from "../DriverRidesList";
import type { MobilityRide } from "@/core/mobility/types/ride";

function ride(status: string, id = "ride-1"): MobilityRide {
  return {
    id,
    status,
    origin: "Origem A",
    destination: "Destino B",
    created_at: new Date().toISOString(),
    passenger: { name: "Ana" },
  } as unknown as MobilityRide;
}

describe("DriverRidesList accept gate (onda329b)", () => {
  it("suspended driver never sees accept, even with available rides", () => {
    const onAccept = vi.fn();
    render(
      <DriverRidesList
        rides={[ride("searching_driver")]}
        type="available"
        onAccept={onAccept}
        loading={false}
        isSuspended
      />,
    );
    expect(screen.queryByRole("button", { name: /aceitar/i })).toBeNull();
    expect(screen.getByText(/suspens/i)).toBeTruthy();
    expect(onAccept).not.toHaveBeenCalled();
  });

  it.each(["completed", "cancelled_by_passenger", "in_progress", "driver_accepted", "driver_arrived", "lixo", ""])(
    "status %s is not acceptable in the available list",
    (status) => {
      render(
        <DriverRidesList
          rides={[ride(status)]}
          type="available"
          onAccept={vi.fn()}
          loading={false}
        />,
      );
      expect(screen.queryByRole("button", { name: /aceitar/i })).toBeNull();
    },
  );

  it.each(["requested", "searching_driver", "driver_assigned", "pending"])(
    "pre-accept status %s keeps accept and fires exact id",
    (status) => {
      const onAccept = vi.fn();
      render(
        <DriverRidesList
          rides={[ride(status, "ride-42")]}
          type="available"
          onAccept={onAccept}
          loading={false}
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: /aceitar/i }));
      expect(onAccept).toHaveBeenCalledTimes(1);
      expect(onAccept.mock.calls[0][0]).toBe("ride-42");
    },
  );

  it("blank ride id never fires accept", () => {
    render(
      <DriverRidesList
        rides={[ride("searching_driver", "  ")]}
        type="available"
        onAccept={vi.fn()}
        loading={false}
      />,
    );
    expect(screen.queryByRole("button", { name: /aceitar/i })).toBeNull();
  });
});
