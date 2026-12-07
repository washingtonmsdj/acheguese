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

  it("abre bairro oficial do Complexo mesmo quando nao esta no seletor", () => {
    useResolveTerritoryFromUrlMock.mockReturnValue({
      status: "resolved_location",
      error: null,
      resolved: {
        kind: "location",
        location: {
          id: "efda7873-3450-4c8a-97a1-cc4b4f3f72db",
          name: "Nordeste de Amaralina",
          slug: "nordeste-de-amaralina",
          type: "neighborhood" as LocationType,
          parent_id: "63c41c29-adce-40f5-a552-e52d176123c3",
          geographic_path: "/br/ba/salvador/nordeste-de-amaralina",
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
      <MemoryRouter initialEntries={["/ba/salvador/nordeste-de-amaralina/empresas"]}>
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

  it("mantem a rota de comunidade para bairro oficial do Complexo", () => {
    useResolveTerritoryFromUrlMock.mockReturnValue({
      status: "resolved_location",
      error: null,
      resolved: {
        kind: "location",
        location: {
          id: "8931da2e-33c7-44dd-a406-bed44d3db1fc",
          name: "Santa Cruz",
          slug: "santa-cruz",
          type: "neighborhood" as LocationType,
          parent_id: "63c41c29-adce-40f5-a552-e52d176123c3",
          geographic_path: "/br/ba/salvador/santa-cruz",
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
      <MemoryRouter initialEntries={["/ba/salvador/santa-cruz/comunidade"]}>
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

  it("mantem detalhe publico de bairro oficial quando a landing esta desabilitada", () => {
    useResolveTerritoryFromUrlMock.mockReturnValue({
      status: "resolved_location",
      error: null,
      resolved: {
        kind: "location",
        location: {
          id: "c7ebd92b-6e35-448e-9b3c-49801e8f3990",
          name: "Vale das Pedrinhas",
          slug: "vale-das-pedrinhas",
          type: "neighborhood" as LocationType,
          parent_id: "63c41c29-adce-40f5-a552-e52d176123c3",
          geographic_path: "/br/ba/salvador/vale-das-pedrinhas",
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
      <MemoryRouter initialEntries={["/ba/salvador/vale-das-pedrinhas/empresas"]}>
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
