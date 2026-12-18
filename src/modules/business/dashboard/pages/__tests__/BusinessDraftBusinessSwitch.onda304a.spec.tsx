import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  context: null as unknown,
  updateBusiness: vi.fn(),
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: () => mocks.context,
}));

vi.mock("@/modules/business/hooks/useBusinessEdit", () => ({
  useBusinessEdit: () => ({
    isLoading: false,
    error: null,
    updateBusiness: mocks.updateBusiness,
  }),
}));

// Editores são controlados (props entram, onChange sai): o spec prova o
// estado da página, sem arrastar mapa/CEP para o teste.
vi.mock("@/core/business/components/settings/AddressEditor", () => ({
  AddressEditor: ({
    address,
    onChange,
  }: {
    address: { street?: string };
    onChange: (next: unknown) => void;
  }) => (
    <input
      aria-label="Rua"
      value={address.street ?? ""}
      onChange={(event) => onChange({ ...address, street: event.target.value })}
    />
  ),
}));

vi.mock("@/core/maps/components/LocationPickerSheet", () => ({
  LocationPickerSheet: () => null,
}));

vi.mock("@/core/business/components/settings/OpeningHoursEditor", () => ({
  OpeningHoursEditor: ({
    hours,
    onChange,
  }: {
    hours: Record<string, { open?: string; close?: string; closed?: boolean }>;
    onChange: (next: unknown) => void;
  }) => (
    <input
      aria-label="Abertura segunda"
      value={hours.segunda?.open ?? ""}
      onChange={(event) =>
        onChange({
          ...hours,
          segunda: {
            ...hours.segunda,
            open: event.target.value,
            close: hours.segunda?.close ?? "18:00",
            closed: false,
          },
        })
      }
    />
  ),
}));

import BusinessLocationPage from "../BusinessLocationPage";
import BusinessOpeningHoursPage from "../BusinessOpeningHoursPage";

function contextFor(id: string, street: string, open: string, close: string) {
  return {
    businessId: id,
    publicUrl: `https://achegue.se/${id}`,
    business: {
      id,
      name: `Empresa ${id}`,
      logo_url: null,
      category: null,
      location_id: `loc-${id}`,
      location: null,
      address: {
        street,
        number: "100",
        complement: "",
        postal_code: "40000-000",
        latitude: -12.97,
        longitude: -38.5,
      },
      business_zip: "40000-000",
      business_city: "Salvador",
      business_state: "BA",
      horario_funcionamento: {
        segunda: { open, close, closed: false },
      },
    },
  };
}

describe("rascunho chaveado por empresa (onda 304A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateBusiness.mockResolvedValue(undefined);
  });

  it("Localização: rascunho da empresa A não aparece nem salva na empresa B", () => {
    mocks.context = contextFor("empresa-a", "Rua A", "08:00", "18:00");
    const { rerender } = render(<BusinessLocationPage />);

    fireEvent.change(screen.getByLabelText("Rua"), {
      target: { value: "Rua A editada" },
    });
    expect(screen.getByRole("button", { name: /Salvar alterações/ })).toBeEnabled();

    // Troca de empresa sem remontar a rota (Outlet sem key na Central):
    // a tela precisa nascer do endereço da empresa atual.
    mocks.context = contextFor("empresa-b", "Rua B", "09:00", "19:00");
    rerender(<BusinessLocationPage />);

    expect(screen.getByLabelText("Rua")).toHaveValue("Rua B");
    expect(screen.getByRole("button", { name: /Salvar alterações/ })).toBeDisabled();
    expect(mocks.updateBusiness).not.toHaveBeenCalled();
  });

  it("Horários: rascunho da empresa A não aparece nem salva na empresa B", () => {
    mocks.context = contextFor("empresa-a", "Rua A", "08:00", "18:00");
    const { rerender } = render(<BusinessOpeningHoursPage />);

    fireEvent.change(screen.getByLabelText("Abertura segunda"), {
      target: { value: "07:00" },
    });
    expect(screen.getByRole("button", { name: /Salvar horários/ })).toBeEnabled();

    mocks.context = contextFor("empresa-b", "Rua B", "09:00", "19:00");
    rerender(<BusinessOpeningHoursPage />);

    expect(screen.getByLabelText("Abertura segunda")).toHaveValue("09:00");
    expect(screen.getByRole("button", { name: /Salvar horários/ })).toBeDisabled();
    expect(mocks.updateBusiness).not.toHaveBeenCalled();
  });
});
