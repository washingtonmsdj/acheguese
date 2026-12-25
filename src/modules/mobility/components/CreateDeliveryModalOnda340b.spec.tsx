import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  toastError: vi.fn(),
  createAddress: vi.fn(),
  geocode: vi.fn(),
  reverseGeocode: vi.fn(),
  extractLocationInfo: vi.fn(),
  formatCompactAddress: vi.fn(),
  getCurrentLocation: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { error: mocks.toastError, success: vi.fn() },
}));

vi.mock("@/shared/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div>{children}</div> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/core/address/services/AddressService", () => ({
  AddressService: class {
    createAddress = mocks.createAddress;
  },
}));

vi.mock("@/core/maps/services/MapGeocodingAdapter", () => ({
  geocodingService: {
    geocode: mocks.geocode,
    reverseGeocode: mocks.reverseGeocode,
    extractLocationInfo: mocks.extractLocationInfo,
    formatCompactAddress: mocks.formatCompactAddress,
  },
}));

vi.mock("@/shared/services/GeolocationService", () => ({
  GeolocationService: { getCurrentLocation: mocks.getCurrentLocation },
}));

vi.mock("../hooks/useDelivery", () => ({
  useDelivery: () => ({
    createDelivery: vi.fn(async () => ({ success: true })),
    isSubmitting: false,
  }),
}));

vi.mock("@/core/location", () => ({
  useLocationContext: () => ({ activeLocation: null }),
}));

vi.mock("@/core/mobility/services/MotoboySourceResolverService", () => ({
  MotoboySourceResolverService: {
    getProfileSummaryById: vi.fn(async () => null),
    getBusinessDataFromSource: vi.fn(async () => null),
    getLocationSummaryById: vi.fn(async () => null),
  },
}));

import { CreateDeliveryModal } from "./CreateDeliveryModal";

const validPickup = {
  addressId: "addr-coleta",
  locationId: "loc-coleta",
  lat: -12.97,
  lng: -38.5,
  label: "Rua Coleta, 1",
};

async function fillValidForm() {
  fireEvent.change(screen.getByPlaceholderText("Nome de quem vai receber"), {
    target: { value: "Maria" },
  });
  fireEvent.change(screen.getByPlaceholderText("Rua, numero, bairro"), {
    target: { value: "Rua Destino, 2" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Buscar endereco" }));
  await screen.findByText("GPS ok");
}

function submitButton() {
  return screen.getByRole("button", { name: /Solicitar Motoboy/ });
}

describe("CreateDeliveryModal onda340b (entrega sem sucesso falso, dado velho ou invalido)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createAddress.mockImplementation(async () => ({
      id: `addr-${mocks.createAddress.mock.calls.length}`,
    }));
    mocks.geocode.mockImplementation(async (text: string) => [
      {
        locationId: "loc-destino",
        latitude: -12.98,
        longitude: -38.51,
        displayName: text,
      },
    ]);
    mocks.extractLocationInfo.mockReturnValue({ locationId: "loc-destino" });
    mocks.reverseGeocode.mockResolvedValue({ displayName: "Rua GPS, 9" });
    mocks.formatCompactAddress.mockReturnValue("Rua GPS, 9");
    mocks.getCurrentLocation.mockResolvedValue({
      coords: { latitude: -12.97, longitude: -38.5 },
    });
  });

  it("falha do envio aparece e preserva o formulario (erro != silencio)", async () => {
    const onOpenChange = vi.fn();
    const onSubmit = vi.fn(async () => ({
      success: false,
      error: "Sem motoboy disponivel agora.",
    }));
    render(
      <CreateDeliveryModal
        open
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
        defaultPickup={validPickup}
        sourceType="passenger"
      />,
    );
    await fillValidForm();
    fireEvent.click(submitButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sem motoboy disponivel agora.",
    );
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByPlaceholderText("Nome de quem vai receber")).toHaveValue(
      "Maria",
    );
  });

  it('success "false" fora do contrato nao fecha nem apaga como sucesso', async () => {
    const onOpenChange = vi.fn();
    const onSubmit = vi.fn(async () => ({ success: "false" }) as never);
    render(
      <CreateDeliveryModal
        open
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
        defaultPickup={validPickup}
        sourceType="passenger"
      />,
    );
    await fillValidForm();
    fireEvent.click(submitButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nao foi possivel solicitar a entrega",
    );
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByPlaceholderText("Nome de quem vai receber")).toHaveValue(
      "Maria",
    );
  });

  it("duplo submit no mesmo tick cria uma entrega so", async () => {
    let release: (value: { success: boolean }) => void = () => {};
    const onSubmit = vi.fn(
      () =>
        new Promise<{ success: boolean }>((resolve) => {
          release = resolve;
        }),
    );
    render(
      <CreateDeliveryModal
        open
        onOpenChange={vi.fn()}
        onSubmit={onSubmit}
        defaultPickup={validPickup}
        sourceType="passenger"
      />,
    );
    await fillValidForm();
    const form = submitButton().closest("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form as HTMLFormElement);
    fireEvent.submit(form as HTMLFormElement);

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(mocks.createAddress).toHaveBeenCalledTimes(1);
    await act(async () => release({ success: true }));
  });

  it("coleta padrao com coordenada invalida e fail-closed", async () => {
    render(
      <CreateDeliveryModal
        open
        onOpenChange={vi.fn()}
        onSubmit={vi.fn(async () => ({ success: true }))}
        defaultPickup={{ ...validPickup, lat: 999 }}
        sourceType="passenger"
      />,
    );
    expect(await screen.findByText("Coleta nao configurada.")).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it("geocode do destino com coordenada invalida nao habilita envio", async () => {
    mocks.geocode.mockResolvedValue([
      {
        locationId: "loc-destino",
        latitude: 999,
        longitude: -38.51,
        displayName: "Rua Destino, 2",
      },
    ]);
    render(
      <CreateDeliveryModal
        open
        onOpenChange={vi.fn()}
        onSubmit={vi.fn(async () => ({ success: true }))}
        defaultPickup={validPickup}
        sourceType="passenger"
      />,
    );
    fireEvent.change(screen.getByPlaceholderText("Nome de quem vai receber"), {
      target: { value: "Maria" },
    });
    fireEvent.change(screen.getByPlaceholderText("Rua, numero, bairro"), {
      target: { value: "Rua Destino, 2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Buscar endereco" }));

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        expect.stringContaining("sem localizacao valida"),
      ),
    );
    expect(screen.queryByText("GPS ok")).not.toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it("limpar destino durante o geocode vence o resultado tardio", async () => {
    let releaseGeocode: (value: unknown[]) => void = () => {};
    mocks.geocode.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseGeocode = resolve as (value: unknown[]) => void;
        }),
    );
    render(
      <CreateDeliveryModal
        open
        onOpenChange={vi.fn()}
        onSubmit={vi.fn(async () => ({ success: true }))}
        defaultPickup={validPickup}
        sourceType="passenger"
      />,
    );
    const dropoff = screen.getByPlaceholderText("Rua, numero, bairro");
    fireEvent.change(dropoff, { target: { value: "Rua Destino, 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar endereco" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Limpar endereco de entrega" }),
    );
    await act(async () =>
      releaseGeocode([
        {
          locationId: "loc-destino",
          latitude: -12.98,
          longitude: -38.51,
          displayName: "Rua Destino, 2",
        },
      ]),
    );

    expect(dropoff).toHaveValue("");
    expect(screen.queryByText("GPS ok")).not.toBeInTheDocument();
  });

  it("reabrir resolve a coleta de novo em vez de reusar GPS velho", async () => {
    const props = {
      onOpenChange: vi.fn(),
      onSubmit: vi.fn(async () => ({ success: true })),
      sourceType: "passenger" as const,
    };
    const { rerender } = render(<CreateDeliveryModal open {...props} />);
    expect(await screen.findByText("Rua GPS, 9")).toBeInTheDocument();

    mocks.formatCompactAddress.mockReturnValue("Rua Nova, 20");
    rerender(<CreateDeliveryModal open={false} {...props} />);
    rerender(<CreateDeliveryModal open {...props} />);

    expect(await screen.findByText("Rua Nova, 20")).toBeInTheDocument();
    expect(mocks.getCurrentLocation).toHaveBeenCalledTimes(2);
  });

  it("sucesso provado fecha o modal", async () => {
    const onOpenChange = vi.fn();
    render(
      <CreateDeliveryModal
        open
        onOpenChange={onOpenChange}
        onSubmit={vi.fn(async () => ({ success: true }))}
        defaultPickup={validPickup}
        sourceType="passenger"
      />,
    );
    await fillValidForm();
    fireEvent.click(submitButton());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});
