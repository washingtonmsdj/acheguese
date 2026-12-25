import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TerritorialSelector } from "./TerritorialSelector";

const place = (id: string, type: string, name: string, parent_id: string | null) => ({
  id,
  type,
  name,
  parent_id,
  slug: id,
  geographic_path: `/${id}`,
});
const state = place("ba", "state", "Bahia", null);
const city = place("ssa", "city", "Salvador", "ba");
const bairro = place("sc", "neighborhood", "Santa Cruz", "ssa");

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({
    findById: async () => bairro,
    findAncestors: async () => [bairro, city, state],
  }),
}));
vi.mock("@/core/location/hooks/useLocationCascade", () => ({
  useLocationCascade: () => ({
    states: [state],
    cities: [city],
    neighborhoods: [bairro],
    loadingStates: false,
    loadingCities: false,
    loadingNeighborhoods: false,
  }),
}));

it("preenche estado, cidade e bairro a partir do bairro já conhecido", async () => {
  const onLocationChange = vi.fn();
  // Como no cadastro: quem usa guarda o valor e devolve como inicial.
  function Form() {
    const [id, setId] = useState<string | null>("sc");
    return (
      <TerritorialSelector
        initialLocationId={id}
        onLocationChange={(nextId, data) => {
          onLocationChange(nextId, data);
          setId(nextId);
        }}
      />
    );
  }
  render(<Form />);

  await waitFor(() => expect(screen.queryByText("Carregando estados…")).not.toBeInTheDocument());
  await waitFor(() =>
    expect(onLocationChange).toHaveBeenLastCalledWith(
      "sc",
      expect.objectContaining({ stateName: "Bahia", cityName: "Salvador", neighborhoodName: "Santa Cruz" }),
    ),
  );
  expect(onLocationChange).not.toHaveBeenCalledWith(null, null);
  expect(screen.getByText("Santa Cruz", { selector: "span" })).toBeInTheDocument();
});
