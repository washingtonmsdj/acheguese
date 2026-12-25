import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { ComplexHill } from "../ComplexHill";
import { AREA_SUBJECT, AREAS, areaPath } from "../nordeste/areas";
import {
  SERVICE_PLACES_COUNT,
  VERIFIED_BUSINESSES_COUNT,
} from "../nordeste/directoryUtils";

describe("ComplexHill", () => {
  it("tem uma casa por área, com cor própria e o link da área", () => {
    render(
      <MemoryRouter>
        <ComplexHill />
      </MemoryRouter>,
    );
    const hill = screen.getByRole("navigation", {
      name: "O que tem no Complexo",
    });
    const houses = within(hill).getAllByRole("link");
    expect(houses.map((house) => house.getAttribute("href")).sort()).toEqual(
      AREAS.map(({ slug }) => areaPath(slug)).sort(),
    );
    expect(new Set(houses.map((house) => house.dataset.subject)).size).toBe(
      AREAS.length,
    );
    expect(new Set(Object.values(AREA_SUBJECT)).size).toBe(AREAS.length);
  });

  it("mostra os números do diretório, sem número inventado", () => {
    render(
      <MemoryRouter>
        <ComplexHill />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("link", {
        name: `Comércio: ${VERIFIED_BUSINESSES_COUNT} empresas`,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", {
        name: `Serviços: ${SERVICE_PLACES_COUNT} lugares`,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Cultura" }).querySelector("strong"),
    ).toBeNull();
  });
});
