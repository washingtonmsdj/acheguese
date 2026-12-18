import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DriverVehicleDetailsCard } from "../DriverVehicleDetailsCard";

const validSnapshot = {
  vehicle_model: "Honda CG 160",
  vehicle_plate: "ABC1D23",
  vehicle_year: 2022,
  vehicle_color: "Preta",
};

describe("DriverVehicleDetailsCard (onda 341B)", () => {
  it("exibe veículo provado como está", () => {
    render(<DriverVehicleDetailsCard driverSnapshot={validSnapshot} />);
    expect(screen.getByText("Honda CG 160")).toBeTruthy();
    expect(screen.getByText("ABC1D23")).toBeTruthy();
    expect(screen.getByText("2022")).toBeTruthy();
    expect(screen.getByText("Preta")).toBeTruthy();
  });

  it("snapshot ausente não quebra a tela nem inventa veículo", () => {
    render(
      <DriverVehicleDetailsCard
        driverSnapshot={null as never}
      />,
    );
    expect(screen.getByText(/indispon/i)).toBeTruthy();
    expect(screen.queryByText("Honda CG 160")).toBeNull();
  });

  it("textos em branco ou fora do tipo viram 'Não informado', nunca vazio como fato", () => {
    render(
      <DriverVehicleDetailsCard
        driverSnapshot={
          {
            vehicle_model: "   ",
            vehicle_plate: 1234567,
            vehicle_year: 2022,
            vehicle_color: "",
          } as never
        }
      />,
    );
    expect(screen.getAllByText("Não informado")).toHaveLength(3);
    expect(screen.getByText("2022")).toBeTruthy();
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, 2022.5, -2022, 0, 1989, 2999])(
    "ano fora do contrato (%s) não é exibido como fato",
    (vehicle_year) => {
      render(
        <DriverVehicleDetailsCard
          driverSnapshot={{ ...validSnapshot, vehicle_year }}
        />,
      );
      expect(screen.getByText("Não informado")).toBeTruthy();
      expect(screen.queryByText(String(vehicle_year))).toBeNull();
    },
  );

  it("ano nos limites do contrato é preservado", () => {
    const nextYear = new Date().getFullYear() + 1;
    const { rerender } = render(
      <DriverVehicleDetailsCard
        driverSnapshot={{ ...validSnapshot, vehicle_year: 1990 }}
      />,
    );
    expect(screen.getByText("1990")).toBeTruthy();
    rerender(
      <DriverVehicleDetailsCard
        driverSnapshot={{ ...validSnapshot, vehicle_year: nextYear }}
      />,
    );
    expect(screen.getByText(String(nextYear))).toBeTruthy();
  });

  it("texto provado é exibido sem espaços das bordas", () => {
    render(
      <DriverVehicleDetailsCard
        driverSnapshot={{ ...validSnapshot, vehicle_model: "  Honda CG 160  " }}
      />,
    );
    expect(screen.getByText("Honda CG 160")).toBeTruthy();
  });
});
