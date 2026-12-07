import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  TerritorialLayout,
  useTerritorialContext,
} from "@/core/routing/components/TerritorialLayout";
import { LocationType, LocationStatus } from "@/core/location/types";
import type { TerritoryResolveResult } from "@/core/routing/hooks/useResolveTerritoryFromUrl";

const useResolveTerritoryFromUrlMock = vi.fn<
  () => TerritoryResolveResult
>();

vi.mock("@/core/routing/hooks/useResolveTerritoryFromUrl", () => ({
  useResolveTerritoryFromUrl: () => useResolveTerritoryFromUrlMock(),
}));

vi.mock("@/core/territorial/hooks/useGroupSurfaceAvailability", () => ({
  useGroupSurfaceAvailability: () => ({
    availability: "full",
    active_member_ids: [],
    result: null,
  }),
}));

vi.mock("@/core/routing/seo/TerritorialSEO", () => ({
  TerritorialSEO: () => null,
}));

vi.mock("../TerritoryComingSoon", () => ({
  TerritoryComingSoon: () => <div data-testid="territory-coming-soon" />,
}));

function ActiveMemberIdsProbe() {
  const { activeMemberIds } = useTerritorialContext();
  return <output data-testid="active-member-ids">{activeMemberIds.join("|")}</output>;
}

function createComplexoResolveResult(): TerritoryResolveResult {
  const anchorCityId = "salvador-city";
  const members = [
    ["member-nordeste", "nordeste-de-amaralina", "Nordeste de Amaralina"],
    ["member-santa-cruz", "santa-cruz", "Santa Cruz"],
    ["member-vale", "vale-das-pedrinhas", "Vale das Pedrinhas"],
    ["member-chapada", "chapada-do-rio-vermelho", "Chapada do Rio Vermelho"],
  ].map(([id, slug, name]) => ({
    id,
    slug,
    name,
    full_name: `${name}, Salvador - BA`,
    type: "neighborhood" as LocationType,
    status: "active" as LocationStatus,
    parent_id: anchorCityId,
    geographic_path: `/br/ba/salvador/${slug}`,
    metadata: {},
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  }));

  return {
    status: "resolved_group",
    error: null,
    resolved: {
      kind: "group",
      group: {
        id: "complexo-group",
        slug: "complexo-do-nordeste-de-amaralina",
        name: "Complexo do Nordeste de Amaralina",
        description: "",
        anchor_city_id: anchorCityId,
        status: "active",
        metadata: {},
        members,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    },
  } as unknown as TerritoryResolveResult;
}

describe("TerritorialLayout", () => {
  beforeEach(() => {
    useResolveTerritoryFromUrlMock.mockReset();
  });

  it("uses all active group members on the cross-module portal root", () => {
    useResolveTerritoryFromUrlMock.mockReturnValue(createComplexoResolveResult());

    render(
      <MemoryRouter
        initialEntries={["/ba/salvador/complexo-do-nordeste-de-amaralina"]}
      >
        <Routes>
          <Route
            path="/:state/:city/:territorySlug"
            element={<TerritorialLayout />}
          >
            <Route index element={<ActiveMemberIdsProbe />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("active-member-ids").textContent).toBe(
      "member-nordeste|member-santa-cruz|member-vale|member-chapada",
    );
  });

  it("keeps an explicit module route restricted to its rollout member IDs", () => {
    useResolveTerritoryFromUrlMock.mockReturnValue(createComplexoResolveResult());

    render(
      <MemoryRouter
        initialEntries={[
          "/ba/salvador/complexo-do-nordeste-de-amaralina/empresas",
        ]}
      >
        <Routes>
          <Route
            path="/:state/:city/:territorySlug/empresas"
            element={<TerritorialLayout />}
          >
            <Route index element={<ActiveMemberIdsProbe />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("active-member-ids").textContent).toBe("");
  });

  it("abre rota publica legitima mesmo quando o bairro nao esta no seletor", () => {
    useResolveTerritoryFromUrlMock.mockReturnValue({
      status: "resolved_location",
      error: null,
      resolved: {
        kind: "location",
        location: {
          id: "district-1",
          name: "Pituba",
          slug: "pituba",
          type: "district" as LocationType,
          parent_id: "city-1",
          geographic_path: "/br/ba/salvador/pituba",
          status: "active" as LocationStatus,
          full_name: "",
          created_at: "2024-01-01T00:00:00Z",
          updated_at: "2024-01-01T00:00:00Z",
          metadata: {
            is_selector_active: false,
            is_navigable: true,
          },
        },
      },
    });

    render(
      <MemoryRouter initialEntries={["/ba/salvador/pituba/empresas"]}>
        <Routes>
          <Route
            path="/:state/:city/:territorySlug/empresas"
            element={<TerritorialLayout />}
          >
            <Route index element={<div>conteudo publico</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("conteudo publico")).toBeInTheDocument();
    expect(
      screen.queryByText((text) => text.includes("Território indisponível")),
    ).not.toBeInTheDocument();
  });

  it("bloqueia rota publica quando o territorio nao e navegavel", () => {
    useResolveTerritoryFromUrlMock.mockReturnValue({
      status: "restricted",
      error: "Pituba nao esta disponivel para navegacao publica no momento.",
      resolved: null,
    });

    render(
      <MemoryRouter initialEntries={["/ba/salvador/pituba/empresas"]}>
        <Routes>
          <Route
            path="/:state/:city/:territorySlug/empresas"
            element={<TerritorialLayout />}
          >
            <Route index element={<div>conteudo publico</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText((text) => text.includes("Território indisponível"))).toBeInTheDocument();
    expect(
      screen.getByText(/nao esta disponivel para navegacao publica/i),
    ).toBeInTheDocument();
  });

  it("nao aplica bloqueio global extra na rota de comunidade", () => {
    useResolveTerritoryFromUrlMock.mockReturnValue({
      status: "resolved_location",
      error: null,
      resolved: {
        kind: "location",
        location: {
          id: "district-1",
          name: "Pituba",
          slug: "pituba",
          type: "district" as LocationType,
          parent_id: "city-1",
          geographic_path: "/br/ba/salvador/pituba",
          status: "active" as LocationStatus,
          full_name: "",
          created_at: "2024-01-01T00:00:00Z",
          updated_at: "2024-01-01T00:00:00Z",
          metadata: {
            is_selector_active: false,
            is_navigable: true,
          },
        },
      },
    });

    render(
      <MemoryRouter initialEntries={["/ba/salvador/pituba/comunidade"]}>
        <Routes>
          <Route
            path="/:state/:city/:territorySlug/comunidade"
            element={<TerritorialLayout />}
          >
            <Route index element={<div>rota comunidade renderizada</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("rota comunidade renderizada")).toBeInTheDocument();
  });

  it("nao bloqueia detail page publica quando apenas a landing estiver desabilitada", () => {
    useResolveTerritoryFromUrlMock.mockReturnValue({
      status: "resolved_location",
      error: null,
      resolved: {
        kind: "location",
        location: {
          id: "district-2",
          name: "Rio Vermelho",
          slug: "rio-vermelho",
          type: "district" as LocationType,
          parent_id: "city-1",
          geographic_path: "/br/ba/salvador/rio-vermelho",
          status: "active" as LocationStatus,
          full_name: "",
          created_at: "2024-01-01T00:00:00Z",
          updated_at: "2024-01-01T00:00:00Z",
          metadata: {
            is_selector_active: false,
            is_landing_enabled: false,
            is_navigable: true,
          },
        },
      },
    });

    render(
      <MemoryRouter initialEntries={["/ba/salvador/rio-vermelho/empresas"]}>
        <Routes>
          <Route
            path="/:state/:city/:territorySlug/empresas"
            element={<TerritorialLayout />}
          >
            <Route index element={<div>detail publico legitimo</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("detail publico legitimo")).toBeInTheDocument();
    expect(
      screen.queryByText((text) => text.includes("Território indisponível")),
    ).not.toBeInTheDocument();
  });
});
