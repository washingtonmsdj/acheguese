import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const hookState = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock("@/modules/admin/hooks/useTerritorialGroups", () => ({
  useTerritorialGroups: () => hookState.current,
}));
vi.mock("@/modules/admin/components/TerritorialGroupForm", () => ({
  TerritorialGroupForm: () => null,
}));

import AdminTerritorialGroups from "../AdminTerritorialGroups";

const group = (over: Record<string, unknown> = {}) => ({
  id: "g1",
  name: "Orla Norte",
  slug: "orla-norte",
  description: "Grupo da orla",
  status: "active",
  anchor_city_id: "city-1",
  members: [{ id: "b1" }, { id: "b2" }],
  ...over,
});

function setup(over: Record<string, unknown> = {}) {
  hookState.current = {
    groups: [group()],
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    togglingGroupId: null,
    toggleStatus: vi.fn(),
    ...over,
  };
  return render(<AdminTerritorialGroups />);
}

describe("AdminTerritorialGroups honesto (onda 336A)", () => {
  it("erro de atualizacao mantem a ultima leitura confirmada com banner", () => {
    setup({ error: new Error("rede caiu") });
    expect(screen.getByText("Orla Norte")).toBeTruthy();
    expect(screen.getByText(/última leitura confirmada/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /tentar novamente/i })).toBeTruthy();
  });

  it("erro sem leitura confirmada nao vira lista vazia", () => {
    setup({ groups: [], error: new Error("rede caiu") });
    expect(screen.getByText(/Nao foi possivel carregar/i)).toBeTruthy();
    expect(screen.queryByText(/Nenhum grupo territorial cadastrado/i)).toBeNull();
  });

  it("status desconhecido nao vira Inativo nem oferece Ativar", () => {
    setup({ groups: [group({ status: "pending" })] });
    expect(screen.getAllByText(/status desconhecido/i).length).toBeGreaterThan(0);
    expect(screen.queryByText("Inativo")).toBeNull();
    const toggle = screen.getByRole("button", { name: /status desconhecido/i });
    expect((toggle as HTMLButtonElement).disabled).toBe(true);
  });

  it("contagem de bairros deduplica e leitura ausente nao vira zero", () => {
    setup({
      groups: [
        group({ members: [{ id: "b1" }, { id: "b1" }, { id: "b2" }] }),
        group({ id: "g2", name: "Sem leitura", slug: "sem-leitura", members: null }),
      ],
    });
    expect(screen.getByText("2 bairros")).toBeTruthy();
    expect(screen.getByText("-- bairros")).toBeTruthy();
    expect(screen.queryByText("0 bairros")).toBeNull();
  });

  it("ativo/inativo e vazio confirmado seguem como antes", () => {
    const { unmount } = setup({ groups: [group({ status: "inactive" })] });
    expect(screen.getByText("Inativo")).toBeTruthy();
    expect(screen.getByRole("button", { name: /ativar/i })).toBeTruthy();
    unmount();
    setup({ groups: [] });
    expect(screen.getByText(/Nenhum grupo territorial cadastrado/i)).toBeTruthy();
  });
});
