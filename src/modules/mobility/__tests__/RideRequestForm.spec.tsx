import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const geocode = vi.fn();
const createAddress = vi.fn();

vi.mock("@/core/maps/services/MapGeocodingAdapter", () => ({
  geocodingService: { geocode: (text: string) => geocode(text) },
}));
vi.mock("@/shared/services/GeolocationService", () => ({
  GeolocationService: {
    getCurrentLocation: () => Promise.reject(new Error("sem GPS")),
  },
}));
vi.mock("@/core/address/services/AddressService", () => ({
  AddressService: class {
    createAddress = createAddress;
  },
}));
vi.mock("../components/BoardingPointsPanel", () => ({
  BoardingPointsPanel: ({ onSelect }: { onSelect: (point: unknown) => void }) => (
    <button
      type="button"
      onClick={() => onSelect({ id: "p1", name: "Mercado", address: "Rua do Ponto" })}
    >
      ponto
    </button>
  ),
}));

import { RideRequestForm } from "../components/ride-request/RideRequestForm";

const PLACES: Record<string, { latitude: number; longitude: number }> = {
  "Rua A": { latitude: -13.001, longitude: -38.001 },
  "Rua B": { latitude: -13.002, longitude: -38.002 },
  "Rua do Ponto": { latitude: -13.009, longitude: -38.009 },
};

async function fill(label: string, text: string) {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value: text } });
  fireEvent.blur(input);
  await waitFor(() => expect(geocode).toHaveBeenCalledWith(text));
  await waitFor(() => expect(input).not.toBeDisabled());
}

const submit = () => fireEvent.click(screen.getByRole("button", { name: "Ver o valor" }));

describe("pedido de corrida", () => {
  beforeEach(() => {
    createAddress.mockImplementation(async () => ({ id: "addr" }));
    geocode.mockImplementation(async (text: string) =>
      PLACES[text]
        ? [{ ...PLACES[text], displayName: text, locationId: "bairro" }]
        : [],
    );
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("envia os endereços validados e sai agora", async () => {
    const onSubmit = vi.fn().mockResolvedValue(true);
    render(<RideRequestForm onSubmit={onSubmit} />);
    await fill("Saindo de", "Rua A");
    await fill("Indo para", "Rua B");
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const data = onSubmit.mock.calls[0][0];
    expect(data).toMatchObject({
      origin: "Rua A", destination: "Rua B", origin_lat: -13.001, destination_lat: -13.002, type: "viagem",
    });
    expect(Math.abs(Date.parse(data.departure_time) - Date.now())).toBeLessThan(10_000);
  });

  it("endereço corrigido e não encontrado nunca reaproveita o antigo", async () => {
    const onSubmit = vi.fn();
    render(<RideRequestForm onSubmit={onSubmit} />);
    await fill("Saindo de", "Rua A");
    await fill("Indo para", "Rua B");
    await fill("Indo para", "Rua que não existe");
    submit();
    await waitFor(() => expect(screen.getByLabelText("Indo para")).toHaveFocus());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(createAddress).not.toHaveBeenCalled();
  });

  it("ponto de embarque usa a posição do ponto, não a da pessoa", async () => {
    const onSubmit = vi.fn().mockResolvedValue(true);
    render(<RideRequestForm onSubmit={onSubmit} />);
    await fill("Saindo de", "Rua A");
    await fill("Indo para", "Rua B");
    fireEvent.click(screen.getByText("Sair de um ponto de embarque"));
    fireEvent.click(screen.getByText("ponto"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Mercado" })).toBeInTheDocument());
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ origin_lat: -13.009, origin_lng: -38.009 });
  });

  it.each(["99", "0", "-1", "2.5", ""])(
    "recusa %j lugares para dividir antes de qualquer escrita",
    async (seats) => {
      const onSubmit = vi.fn();
      render(<RideRequestForm onSubmit={onSubmit} />);
      await fill("Saindo de", "Rua A");
      await fill("Indo para", "Rua B");
      fireEvent.click(screen.getByRole("button", { name: /^Viagem/ }));
      fireEvent.click(screen.getByRole("radio", { name: /Dividir a viagem/ }));
      fireEvent.change(screen.getByLabelText("Lugares para dividir"), {
        target: { value: seats },
      });
      submit();
      expect(onSubmit).not.toHaveBeenCalled();
      expect(createAddress).not.toHaveBeenCalled();
    },
  );

  it("recusa horário que já passou", async () => {
    const onSubmit = vi.fn();
    render(<RideRequestForm onSubmit={onSubmit} />);
    await fill("Saindo de", "Rua A");
    await fill("Indo para", "Rua B");
    fireEvent.click(screen.getByRole("button", { name: /^Quando/ }));
    fireEvent.click(screen.getByRole("radio", { name: /Agendar/ }));
    fireEvent.change(screen.getByLabelText("Dia e hora"), {
      target: { value: "2020-01-01T10:00" },
    });
    submit();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(createAddress).not.toHaveBeenCalled();
  });

  it("dois toques no mesmo instante criam um pedido só", async () => {
    let release!: (accepted: boolean) => void;
    const onSubmit = vi.fn(
      () => new Promise<boolean>((resolve) => { release = resolve; }),
    );
    const { container } = render(<RideRequestForm onSubmit={onSubmit} />);
    await fill("Saindo de", "Rua A");
    await fill("Indo para", "Rua B");
    const form = container.querySelector("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(createAddress).toHaveBeenCalledTimes(2);
    release(false);
    await waitFor(() => expect(screen.getByRole("button", { name: "Ver o valor" })).toBeEnabled());
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("mantém o pedido quando a pessoa não aceita o valor", async () => {
    render(<RideRequestForm onSubmit={vi.fn().mockResolvedValue(false)} />);
    await fill("Saindo de", "Rua A");
    await fill("Indo para", "Rua B");
    submit();
    await waitFor(() => expect(screen.getByRole("button", { name: "Ver o valor" })).toBeEnabled());
    expect(screen.getByLabelText("Indo para")).toHaveValue("Rua B");
  });
});
