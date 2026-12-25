import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import GastronomySetupPage from "../pages/GastronomySetupPage";

const state = vi.hoisted(() => ({
  profile: null as Record<string, unknown> | null,
  save: vi.fn(async () => true),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  useParams: () => ({}),
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useOptionalBusinessDashboardContext: () => null,
}));

vi.mock("@/core/verticals", () => ({
  getCuisineSuggestionFromCategory: () => null,
}));

vi.mock("../hooks/useGastronomySetup", () => ({
  useGastronomySetup: () => ({
    profile: state.profile,
    businessCategory: null,
    isLoading: false,
    isNew: false,
    isSubmitting: false,
    save: state.save,
  }),
}));

const PAYMENT_SWITCH_NAMES = [
  "Aceitar PIX",
  "Aceitar dinheiro",
  "Aceitar cartao na entrega/retirada",
  "Aceitar link de pagamento",
] as const;

function profileWithMetadata(metadata: unknown) {
  return {
    cuisine_type: "brasileira",
    price_range: "$",
    delivery_enabled: false,
    takeout_enabled: true,
    dine_in_enabled: true,
    accepts_reservations: false,
    has_parking: false,
    has_wifi: false,
    has_accessibility: false,
    has_kids_area: false,
    has_live_music: false,
    metadata,
  };
}

function checkedStates() {
  return PAYMENT_SWITCH_NAMES.map(
    (name) =>
      screen.getByRole("switch", { name }).getAttribute("aria-checked") ===
      "true",
  );
}

/**
 * Onda 307A — residual da 300A (gestor): a lista gravada
 * `accepted_payment_methods: []` (gestor desmarcou tudo) era relida pelo
 * setup como "tudo marcado" (`length === 0 || includes`), ressuscitando
 * pix/dinheiro/cartao que a loja nao aceita — e um salvar qualquer
 * regravava os tres sem o gestor pedir (fail-open).
 *
 * Lista presente e autoritativa, mesmo vazia ou so com desconhecidos:
 * nada marcado. Defaults (pix/dinheiro/cartao) so para perfil nunca
 * configurado (chave ausente/nao-lista), espelhando o checkout (300A).
 */
describe("onda 307A — setup nao ressuscita formas de pagamento de lista vazia", () => {
  beforeEach(() => {
    state.profile = null;
    state.save.mockClear();
  });

  it("lista vazia autoritativa: nenhum interruptor marcado", () => {
    state.profile = profileWithMetadata({ accepted_payment_methods: [] });
    render(<GastronomySetupPage businessId="biz-1" businessDataId="bd-1" />);
    expect(checkedStates()).toEqual([false, false, false, false]);
  });

  it("lista so com desconhecidos/nao-strings: nada marcado (fail-closed)", () => {
    state.profile = profileWithMetadata({
      accepted_payment_methods: ["boleto", 42, null],
    });
    render(<GastronomySetupPage businessId="biz-1" businessDataId="bd-1" />);
    expect(checkedStates()).toEqual([false, false, false, false]);
  });

  it("salvar com lista vazia nao regrava pix/dinheiro/cartao: bloqueia sem metodo", async () => {
    state.profile = profileWithMetadata({ accepted_payment_methods: [] });
    render(<GastronomySetupPage businessId="biz-1" businessDataId="bd-1" />);
    fireEvent.click(
      screen.getByRole("button", { name: "Salvar Alteracoes" }),
    );
    const alert = await waitFor(() => {
      const el = document.getElementById("gastronomy-setup-payment-error");
      expect(el).toBeTruthy();
      return el as HTMLElement;
    });
    expect(alert.textContent).toBe(
      "Selecione ao menos uma forma de pagamento.",
    );
    expect(state.save).not.toHaveBeenCalled();
  });

  it("perfil nunca configurado (chave ausente): defaults pix/dinheiro/cartao", () => {
    state.profile = profileWithMetadata({});
    render(<GastronomySetupPage businessId="biz-1" businessDataId="bd-1" />);
    expect(checkedStates()).toEqual([true, true, true, false]);
  });

  it("lista parcial gravada: so os metodos gravados marcados", () => {
    state.profile = profileWithMetadata({
      accepted_payment_methods: ["cash", "payment_link"],
    });
    render(<GastronomySetupPage businessId="biz-1" businessDataId="bd-1" />);
    expect(checkedStates()).toEqual([false, true, false, true]);
  });
});
