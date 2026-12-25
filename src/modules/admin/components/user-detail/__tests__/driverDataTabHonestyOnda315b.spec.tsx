import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DriverDetail } from "@/modules/admin/hooks/useAdminUserDetail";
import { DriverDataTab } from "../DriverDataTab";

const base: DriverDetail = {
  profile_id: "p1",
  license_number: "123",
  license_category: "AB",
  license_expiry: "2030-01-15",
  license_state: "BA",
  vehicle_type: "moto",
  vehicle_plate: "ABC1D23",
  vehicle_model: "CG",
  vehicle_year: 2022,
  vehicle_color: "preta",
  documents_verified: true,
  documents_verified_at: null,
  background_check_status: "ok",
  background_check_date: null,
  rating: 4.5,
  total_rides: 10,
  total_rides_completed: 8,
  total_rides_cancelled: 2,
  acceptance_rate: 90,
  cancellation_rate: 20,
  can_do_rides: true,
  can_do_delivery: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  is_online: false,
  is_available: false,
  current_lat: null,
  current_lng: null,
  last_location_update: null,
  last_seen_at: null,
  active_ride_id: null,
  active_ride_mode: null,
};

describe("DriverDataTab honestidade (onda 315B)", () => {
  it("modalidade dupla não esconde corridas", () => {
    render(<DriverDataTab driverData={{ ...base, can_do_delivery: true }} />);
    expect(screen.getByText("Corridas e entregas")).toBeInTheDocument();
  });

  it("habilitação desconhecida não vira 'Não habilitada'", () => {
    render(
      <DriverDataTab
        driverData={{ ...base, can_do_rides: null, can_do_delivery: null }}
      />,
    );
    expect(screen.queryByText("Não habilitada")).not.toBeInTheDocument();
    expect(screen.getByText("Não informado")).toBeInTheDocument();
  });

  it("documentos desconhecidos não viram pendentes", () => {
    render(<DriverDataTab driverData={{ ...base, documents_verified: null }} />);
    expect(screen.queryByText("Documentos pendentes")).not.toBeInTheDocument();
    expect(screen.getByText("Documentos: não informado")).toBeInTheDocument();
  });

  it("métricas nulas não viram zero", () => {
    render(
      <DriverDataTab
        driverData={{
          ...base,
          total_rides: null,
          total_rides_completed: null,
          total_rides_cancelled: null,
          acceptance_rate: null,
        }}
      />,
    );
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
    expect(screen.getAllByText("Indisponível").length).toBeGreaterThanOrEqual(4);
  });

  it("validade inválida não exibe Invalid Date", () => {
    render(<DriverDataTab driverData={{ ...base, license_expiry: "lixo" }} />);
    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
    expect(screen.getByText("Data indisponível")).toBeInTheDocument();
  });

  it("modo de operação ativa desconhecido não vira Corrida", () => {
    render(
      <DriverDataTab
        driverData={{ ...base, active_ride_id: "r1", active_ride_mode: "outro" }}
      />,
    );
    expect(screen.queryByText("Corrida")).not.toBeInTheDocument();
    expect(screen.getByText("Não informado")).toBeInTheDocument();
  });

  it("valores provados continuam exibidos", () => {
    render(<DriverDataTab driverData={base} />);
    expect(screen.getByText("Corridas")).toBeInTheDocument();
    expect(screen.getByText("Documentos verificados")).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.getByText("90%")).toBeInTheDocument();
  });
});
