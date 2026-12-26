import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requestClaim: vi.fn() }));
vi.mock("@/core/business/services/BusinessClaimService", () => ({ BusinessClaimService: mocks }));

import { BusinessClaimSection } from "./BusinessClaimSection";

function renderSection(isAuthenticated: boolean) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BusinessClaimSection
          businessId="biz-1"
          businessName="Padaria"
          isAuthenticated={isAuthenticated}
          loginHref="/login?redirectTo=%2Fpadaria"
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => vi.clearAllMocks());

describe("BusinessClaimSection", () => {
  it("visitante é levado a entrar e voltar para a mesma página", async () => {
    renderSection(false);
    expect(await screen.findByRole("link", { name: "Entrar para assumir" })).toHaveAttribute(
      "href",
      "/login?redirectTo=%2Fpadaria",
    );
  });

  it("só envia com a explicação preenchida e confirma o pedido", async () => {
    mocks.requestClaim.mockResolvedValue({ id: "c1", status: "pendente", created: true });
    renderSection(true);
    fireEvent.click(await screen.findByRole("button", { name: "Assumir esta página" }));
    const send = screen.getByRole("button", { name: "Enviar pedido" });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Como podemos confirmar que é você?"), {
      target: { value: "Sou a dona, liguem de manhã" },
    });
    fireEvent.click(send);
    expect(await screen.findByRole("status")).toHaveTextContent("Pedido enviado");
    expect(mocks.requestClaim).toHaveBeenCalledWith({
      businessId: "biz-1",
      message: "Sou a dona, liguem de manhã",
    });
  });

  it("falha no envio mantém o texto e avisa", async () => {
    mocks.requestClaim.mockRejectedValue(new Error("x"));
    renderSection(true);
    fireEvent.click(await screen.findByRole("button", { name: "Assumir esta página" }));
    const field = screen.getByLabelText("Como podemos confirmar que é você?");
    fireEvent.change(field, { target: { value: "Sou a dona da padaria" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não deu para enviar");
    expect(field).toHaveValue("Sou a dona da padaria");
  });
});
