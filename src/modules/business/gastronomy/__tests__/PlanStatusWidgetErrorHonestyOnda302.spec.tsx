import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PlanStatusWidget } from "../components/PlanStatusWidget";

const refetch = vi.fn();
const state = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock("@/core/billing/hooks/useEntitlements", () => ({
  useEntitlements: () => state.current,
}));

const entitlements = {
  planTier: "free",
  planName: "Free",
  maxMenuItems: 20,
  maxImages: 10,
};

function renderWidget() {
  return render(
    <MemoryRouter>
      <PlanStatusWidget businessId="biz-1" businessDataId="data-1" currentMenuItems={5} currentImages={2} />
    </MemoryRouter>,
  );
}

describe("Onda 302A — PlanStatusWidget: erro de leitura ≠ widget ausente", () => {
  beforeEach(() => {
    refetch.mockClear();
  });

  it("erro sem entitlements: alerta honesto com retry, não some em silêncio", () => {
    state.current = { entitlements: null, isLoading: false, isError: true, error: new Error("boom"), refetch };
    renderWidget();
    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar/i);
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("erro com cache: mantém limites conhecidos e avisa que podem estar desatualizados", () => {
    state.current = { entitlements, isLoading: false, isError: true, error: new Error("boom"), refetch };
    renderWidget();
    expect(screen.getByText("5 / 20")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/desatualizad/i);
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("leitura ok: limites sem alerta", () => {
    state.current = { entitlements, isLoading: false, isError: false, error: null, refetch };
    renderWidget();
    expect(screen.getByText("5 / 20")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
