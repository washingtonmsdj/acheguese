import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { locationGeocodingService } from "@/core/location/services/LocationGeocodingService";
import { MapSearchControl } from "./MapSearchControl";

vi.mock("@/core/location/services/LocationGeocodingService", () => ({
  locationGeocodingService: { geocode: vi.fn() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const geocode = vi.mocked(locationGeocodingService.geocode);

function geoResult(id: string, street: string, lat: number, lng: number) {
  return {
    providerPlaceId: id,
    providerAddress: { street },
    systemAddress: { neighborhood: "Centro", city: "Salvador" },
    displayAddress: `${street}, Centro, Salvador`,
    coordinates: { latitude: lat, longitude: lng },
  };
}

const DOIS_RESULTADOS = [
  geoResult("a", "Rua Chile", -12.97, -38.51),
  geoResult("b", "Avenida Sete", -12.98, -38.52),
];

function renderControl(onResultSelect = vi.fn()) {
  render(
    <MapSearchControl
      type="geocoding"
      placeholder="Buscar endereço"
      debounceMs={0}
      onResultSelect={onResultSelect}
    />,
  );
  return { input: screen.getByRole("combobox"), onResultSelect };
}

/** Deixa debounce (0ms) + promise do geocoding assentarem dentro de act. */
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

async function buscar(input: HTMLElement, termo = "rua") {
  fireEvent.change(input, { target: { value: termo } });
  await flush();
  return screen.getByRole("listbox");
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("MapSearchControl combobox APG (onda 277)", () => {
  it("expõe aria-controls/expanded e opções não-focáveis com aria-selected", async () => {
    geocode.mockResolvedValue(DOIS_RESULTADOS as never);
    const { input } = renderControl();

    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(input).toHaveAttribute("aria-autocomplete", "list");
    expect(input).not.toHaveAttribute("aria-activedescendant");

    const listbox = await buscar(input);
    expect(input).toHaveAttribute("aria-expanded", "true");
    expect(input.getAttribute("aria-controls")).toBe(listbox.id);
    expect(listbox.id).not.toBe("");

    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(2);
    for (const option of options) {
      // option de listbox não é button nem entra na ordem de Tab
      expect(option.tagName).toBe("DIV");
      expect(option).not.toHaveAttribute("tabindex");
      expect(option).toHaveAttribute("aria-selected", "false");
      expect(option.id).not.toBe("");
    }
    // seleção manual: nada ativo até navegar
    expect(input).not.toHaveAttribute("aria-activedescendant");
  });

  it("setas com wrap, Home/End e Enter selecionam mantendo foco no input", async () => {
    geocode.mockResolvedValue(DOIS_RESULTADOS as never);
    const { input, onResultSelect } = renderControl();
    await buscar(input);
    const [primeira, segunda] = screen.getAllByRole("option");
    act(() => input.focus());

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", primeira.id);
    expect(primeira).toHaveAttribute("aria-selected", "true");
    expect(segunda).toHaveAttribute("aria-selected", "false");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", segunda.id);

    // wrap pra baixo e pra cima
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", primeira.id);
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveAttribute("aria-activedescendant", segunda.id);

    fireEvent.keyDown(input, { key: "Home" });
    expect(input).toHaveAttribute("aria-activedescendant", primeira.id);
    fireEvent.keyDown(input, { key: "End" });
    expect(input).toHaveAttribute("aria-activedescendant", segunda.id);

    fireEvent.keyDown(input, { key: "Enter" });
    expect(onResultSelect).toHaveBeenCalledWith(-12.98, -38.52);
    expect(input).toHaveValue("Avenida Sete");
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(input);
  });

  it("Escape fecha e seta reabre; Tab fecha sem prender o foco", async () => {
    geocode.mockResolvedValue(DOIS_RESULTADOS as never);
    const { input } = renderControl();
    await buscar(input);

    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(input).toHaveValue("rua");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    const [primeira] = screen.getAllByRole("option");
    expect(input).toHaveAttribute("aria-activedescendant", primeira.id);

    fireEvent.keyDown(input, { key: "Tab" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(input).toHaveAttribute("aria-expanded", "false");
  });

  it("mouse: hover ativa a opção e mousedown seleciona", async () => {
    geocode.mockResolvedValue(DOIS_RESULTADOS as never);
    const { input, onResultSelect } = renderControl();
    await buscar(input);
    const [, segunda] = screen.getAllByRole("option");

    fireEvent.mouseEnter(segunda);
    expect(segunda).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveAttribute("aria-activedescendant", segunda.id);

    fireEvent.mouseDown(segunda);
    expect(onResultSelect).toHaveBeenCalledWith(-12.98, -38.52);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("loading expõe aria-busy enquanto o geocoding não responde", async () => {
    let resolver!: (value: never[]) => void;
    geocode.mockReturnValue(
      new Promise((resolve) => {
        resolver = resolve;
      }) as never,
    );
    const { input } = renderControl();

    fireEvent.change(input, { target: { value: "rua" } });
    await flush();
    expect(input).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    await act(async () => resolver([]));
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-busy", "false");
  });
});

describe("MapSearchControl estados not-found × error (onda 277)", () => {
  it("lista vazia é not-found (role=status), sem listbox nem alerta", async () => {
    geocode.mockResolvedValue([] as never);
    const { input } = renderControl();

    fireEvent.change(input, { target: { value: "xyz inexistente" } });
    await flush();

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Nenhum local encontrado");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(input).toHaveAttribute("aria-expanded", "true");
  });

  it("erro de geocoding é role=alert com retry — nunca 'não encontrado' silencioso", async () => {
    geocode.mockRejectedValueOnce(new Error("provedor fora do ar"));
    const { input } = renderControl();

    fireEvent.change(input, { target: { value: "rua" } });
    await flush();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível buscar agora");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByText(/Nenhum local encontrado/)).not.toBeInTheDocument();

    // retry refaz a mesma busca e mostra os resultados
    geocode.mockResolvedValue(DOIS_RESULTADOS as never);
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await flush();

    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(geocode).toHaveBeenLastCalledWith(
      expect.objectContaining({ query: "rua", country: "BR" }),
    );
  });
});
