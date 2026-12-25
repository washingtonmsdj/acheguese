import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ComplexHill } from "../ComplexHill";
import { AREA_SUBJECT, AREAS, areaPath } from "../nordeste/areas";
import {
  SERVICE_PLACES_COUNT,
  VERIFIED_BUSINESSES_COUNT,
} from "../nordeste/directoryUtils";

const agenda = vi.hoisted(() => ({ data: undefined as unknown[] | undefined }));
vi.mock("../nordeste/useAgendaEvents", () => ({ useAgendaEvents: () => agenda }));

const renderHill = () =>
  render(
    <MemoryRouter>
      <ComplexHill />
    </MemoryRouter>,
  );

describe("ComplexHill", () => {
  beforeEach(() => {
    agenda.data = undefined;
  });

  it("tem uma casa por área, com cor própria e o link da área", () => {
    renderHill();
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

  it("a casa da agenda conta os eventos reais; sem leitura, mostra só o nome", () => {
    const { unmount } = renderHill();
    expect(screen.getByRole("link", { name: "Agenda" })).toBeTruthy();
    unmount();

    agenda.data = [{ id: "1" }];
    renderHill();
    expect(screen.getByRole("link", { name: "Agenda: 1 evento" })).toBeTruthy();
  });

  it("mostra os números do diretório, sem número inventado", () => {
    renderHill();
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
