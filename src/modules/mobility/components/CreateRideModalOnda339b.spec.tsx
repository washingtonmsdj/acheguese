import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  toastError: vi.fn(),
  createAddress: vi.fn(),
  geocode: vi.fn(),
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
    reverseGeocode: vi.fn(async () => null),
    extractLocationInfo: vi.fn(() => ({})),
    formatCompactAddress: vi.fn(() => ""),
  },
}));

vi.mock("@/shared/services/GeolocationService", () => ({
  GeolocationService: {
    getCurrentLocation: vi.fn(async () => {
      throw new Error("sem GPS no teste");
    }),
  },
}));

vi.mock("./BoardingPointsPanel", () => ({
  BoardingPointsPanel: ({
    onSelect,
  }: {
    onSelect: (point: Record<string, unknown>) => void;
  }) => (
    <button
      type="button"
      onClick={() =>
        onSelect({
          id: "ponto-1",
          name: "Praça Central",
          description: "",
          type: "praca",
          address: "Rua do Ponto, 10",
          rides_count: 3,
        })
      }
    >
      Selecionar ponto mock
    </button>
  ),
}));

vi.mock("./TrustRideFilter", () => ({
  TrustRideFilter: () => null,
}));

import { CreateRideModal } from "./CreateRideModal";

async function fillRoute() {
  fireEvent.change(
    await screen.findByPlaceholderText("Digite o endereço de origem"),
    {
      target: { value: "Rua Origem, 1" },
    },
  );
  fireEvent.change(screen.getByPlaceholderText("Para onde você vai?"), {
    target: { value: "Rua Destino, 2" },
  });
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: /Solicitar corrida/ }));
}

describe("CreateRideModal onda339b (solicitação sem dado inválido/inventado)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createAddress.mockImplementation(async () => ({
      id: `addr-${mocks.createAddress.mock.calls.length}`,
    }));
    mocks.geocode.mockImplementation(async (text: string) => [
      {
        locationId: "loc-1",
        latitude: -12.97,
        longitude: -38.5,
        displayName: text,
      },
    ]);
  });

  it("agendada no passado não cria endereço nem corrida", async () => {
    const onSubmit = vi.fn();
    const { container } = render(
      <CreateRideModal open onOpenChange={vi.fn()} onSubmit={onSubmit} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Agendada/ }));
    await fillRoute();
    const when = container.querySelector('input[type="datetime-local"]');
    expect(when).not.toBeNull();
    fireEvent.change(when!, { target: { value: "2020-01-01T10:00" } });
    submit();

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(mocks.createAddress).not.toHaveBeenCalled();
  });

  it.each(["99", "0", "-1", "2.5", ""])(
    "carona com vagas %j é recusada antes de qualquer escrita",
    async (seats) => {
      const onSubmit = vi.fn();
      const { container } = render(
        <CreateRideModal open onOpenChange={vi.fn()} onSubmit={onSubmit} />,
      );
      fireEvent.click(screen.getByRole("button", { name: /Compartilhada/ }));
      await fillRoute();
      const seatsInput = container.querySelector('input[type="number"]');
      expect(seatsInput).not.toBeNull();
      fireEvent.change(seatsInput!, { target: { value: seats } });
      submit();

      await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
      expect(onSubmit).not.toHaveBeenCalled();
      expect(mocks.createAddress).not.toHaveBeenCalled();
    },
  );

  it("viagem sai agora no submit, sem horário escondido deslocado", async () => {
    const onSubmit = vi.fn(async () => undefined);
    render(<CreateRideModal open onOpenChange={vi.fn()} onSubmit={onSubmit} />);
    await fillRoute();
    const before = Date.now();
    submit();

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const data = onSubmit.mock.calls[0][0] as {
      departure_time: string;
      available_seats?: number;
    };
    const departure = new Date(data.departure_time).getTime();
    expect(departure).toBeGreaterThanOrEqual(before - 1000);
    expect(departure).toBeLessThanOrEqual(Date.now() + 1000);
    expect(data.available_seats).toBeUndefined();
  });

  it("ponto de embarque selecionado dispensa origem digitada", async () => {
    const onSubmit = vi.fn(async () => undefined);
    render(<CreateRideModal open onOpenChange={vi.fn()} onSubmit={onSubmit} />);
    fireEvent.click(
      screen.getByRole("button", { name: /escolher ponto de embarque/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Selecionar ponto mock" }));

    const originInput = (await screen.findByPlaceholderText(
      "Digite o endereço de origem",
    )) as HTMLInputElement;
    expect(originInput.required).toBe(false);
    fireEvent.change(screen.getByPlaceholderText("Para onde você vai?"), {
      target: { value: "Rua Destino, 2" },
    });
    submit();

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(
      (onSubmit.mock.calls[0][0] as { origin: string }).origin,
    ).toContain("Praça Central");
  });

  it("origem digitada depois do ponto vence o ponto antigo", async () => {
    const onSubmit = vi.fn(async () => undefined);
    render(<CreateRideModal open onOpenChange={vi.fn()} onSubmit={onSubmit} />);
    fireEvent.click(
      screen.getByRole("button", { name: /escolher ponto de embarque/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Selecionar ponto mock" }));
    await fillRoute();
    submit();

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect((onSubmit.mock.calls[0][0] as { origin: string }).origin).toBe(
      "Rua Origem, 1",
    );
  });

  it("duplo submit no mesmo tick cria uma corrida só", async () => {
    let release!: () => void;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const { container } = render(
      <CreateRideModal open onOpenChange={vi.fn()} onSubmit={onSubmit} />,
    );
    await fillRoute();
    const form = container.querySelector("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);
    fireEvent.submit(form!);

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    release();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Solicitar corrida/ }),
      ).not.toBeDisabled(),
    );
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(mocks.createAddress).toHaveBeenCalledTimes(2);
  });
});
