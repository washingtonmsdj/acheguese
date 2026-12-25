import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createDriver = vi.fn();
let search = "";

const input = {
  name: "Maria Silva",
  licenseNumber: "12345678900",
  licenseCategory: "AB" as const,
  licenseExpiry: "2030-01-01",
  licenseState: "BA",
  vehicleType: "motorcycle" as const,
  vehiclePlate: "ABC1D23",
  vehicleModel: "Honda CG",
  vehicleYear: 2024,
  vehicleColor: "Preta",
  city: "Salvador",
};
const documents = {
  cnhFile: new File(["cnh"], "cnh.jpg", { type: "image/jpeg" }),
  crlvFile: new File(["crlv"], "crlv.jpg", { type: "image/jpeg" }),
};

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams(search)],
}));
vi.mock("@/core/profiles/contexts/multi-profile-runtime-context", () => ({
  useMultiProfileContext: () => ({
    refetch: vi.fn(),
    setModuleContext: vi.fn(),
    effectiveProfile: null,
  }),
}));
vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ profiles: [] }),
}));
vi.mock("@/modules/mobility/hooks/useMobilityUrls", () => ({
  useMobilityUrls: () => ({ home: "/mobilidade" }),
}));
vi.mock("@/core/profiles/components/ActiveProfileBadge", () => ({
  ActiveProfileBadge: () => null,
}));
vi.mock("@/modules/mobility/components/MobilityOperationalSeo", () => ({
  MobilityOperationalSeo: () => null,
}));
vi.mock("@/modules/mobility/hooks/useDriverCreateMultiProfile", () => ({
  useDriverCreateMultiProfile: () => ({ createDriver, isLoading: false }),
}));
vi.mock(
  "@/modules/mobility/components/driver/DriverRegistrationForm",
  () => ({
    DriverRegistrationForm: ({
      onSubmit,
    }: {
      onSubmit: (i: typeof input, d: typeof documents) => void;
    }) => (
      <button type="button" onClick={() => onSubmit(input, documents)}>
        enviar
      </button>
    ),
  }),
);

import CriarMotoristaPage from "./CriarMotoristaPage";

describe("CriarMotoristaPage documentos (onda 333B)", () => {
  beforeEach(() => {
    createDriver.mockClear();
    search = "";
  });

  it("motoboy: repassa CNH/CRLV junto das capacidades", () => {
    search = "type=motoboy";
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CriarMotoristaPage />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "enviar" }));
    expect(createDriver).toHaveBeenCalledTimes(1);
    expect(createDriver).toHaveBeenCalledWith(
      expect.objectContaining({
        capabilities: { can_do_delivery: true, can_do_rides: false },
      }),
      documents,
    );
  });

  it("motorista: repassa CNH/CRLV junto das capacidades", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CriarMotoristaPage />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "enviar" }));
    expect(createDriver).toHaveBeenCalledWith(
      expect.objectContaining({
        capabilities: { can_do_delivery: false, can_do_rides: true },
      }),
      documents,
    );
  });
});
