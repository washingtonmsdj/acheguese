import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import GastronomySetupPage from "../pages/GastronomySetupPage";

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
    profile: null,
    businessCategory: null,
    isLoading: false,
    isNew: true,
    isSubmitting: false,
    save: vi.fn(),
  }),
}));

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const SETUP_PAGE = `${BASE}/pages/GastronomySetupPage.tsx`;

const CUISINE_ERROR_ID = "gastronomy-setup-cuisine-error";
const PAYMENT_ERROR_ID = "gastronomy-setup-payment-error";
const PAYMENT_SWITCH_NAMES = [
  "Aceitar PIX",
  "Aceitar dinheiro",
  "Aceitar cartao na entrega/retirada",
  "Aceitar link de pagamento",
];

/**
 * Onda 22 — erros de validação da configuração anunciados e associados.
 *
 * As ondas 5–21 fecharam tamanho, nomes, `alt`, teclado, campos, expansão,
 * localização atual, seleção da nota e o nome dos interruptores. Faltava a
 * classe dos ERROS de formulário na mesma página de configuração: os dois
 * erros de validação eram um `<p>` solto no fim do campo/cartão — sem `id`,
 * sem `role="alert"` e sem nenhum vínculo com o controle julgado. Quem usa
 * leitor de tela submetia o formulário, nada era anunciado e, ao voltar ao
 * campo, nada ligava o erro a ele (o formulário compartilhado do módulo
 * faz isso por construção via FormControl/FormMessage: `aria-invalid` +
 * `aria-describedby` → id da mensagem).
 *
 * Defeitos medidos nesta onda (os únicos 2 erros da página):
 * - `cuisine_type`: o erro saía num `<p>` sem id; o `SelectTrigger` não
 *   tinha `aria-invalid` nem `aria-describedby`.
 * - Regra de pagamento (refine sobre os 4 interruptores de pagamento): o
 *   erro saía num `<p>` solto no fim do cartão "Entrega e Pagamento", sem
 *   `role="alert"` e sem vínculo com nenhum dos 4 interruptores julgados.
 */
describe("onda 22 — erros da configuração são anunciados e associados", () => {
  it("fonte: o erro de culinária tem id e role=alert; o Select aponta pra ele", () => {
    const source = read(SETUP_PAGE);
    expect(source).toContain(`id="${CUISINE_ERROR_ID}"`);
    const trigger = source.match(
      /<SelectTrigger[^>]*id="gastronomy-setup-cuisine"[^>]*>/,
    )?.[0];
    expect(trigger).toBeTruthy();
    expect(trigger).toContain("aria-invalid={!!form.formState.errors.cuisine_type}");
    expect(trigger).toContain(`"${CUISINE_ERROR_ID}"`);
    expect(trigger).toContain("aria-describedby");
  });

  it("fonte: o erro da regra de pagamento tem id, role=alert e os 4 interruptores apontam pra ele", () => {
    const source = read(SETUP_PAGE);
    expect(source).toContain(`id="${PAYMENT_ERROR_ID}"`);
    // o bloco do mapa de pagamentos é o único Switch com aria-describedby
    const paymentBlock = source.slice(
      source.indexOf("accepts_payment_link"),
      source.indexOf("Se sua empresa nao usa gateway/link"),
    );
    expect(paymentBlock).toContain("aria-describedby");
    expect(paymentBlock).toContain(`"${PAYMENT_ERROR_ID}"`);
    expect(paymentBlock).toContain(
      "aria-invalid={!!form.formState.errors.accepts_payment_pix}",
    );
  });

  it("fonte: nenhum erro da página é um <p> solto (varredura dos 2 parágrafos de erro)", () => {
    const source = read(SETUP_PAGE);
    const errorParagraphs = [
      ...source.matchAll(/<p\b[^>]*className="text-xs text-destructive"[^>]*>/g),
    ].map((m) => m[0]);
    expect(errorParagraphs).toHaveLength(2);
    for (const paragraph of errorParagraphs) {
      expect(paragraph).toContain('role="alert"');
      expect(paragraph).toContain('id="gastronomy-setup-');
    }
  });

  it("renderizado: sem erro, culinária e pagamentos não se declaram inválidos nem descrevem erro", () => {
    render(<GastronomySetupPage businessId="biz-1" businessDataId="bd-1" />);
    const cuisine = document.getElementById("gastronomy-setup-cuisine");
    expect(cuisine?.getAttribute("aria-invalid")).toBe("false");
    expect(cuisine?.hasAttribute("aria-describedby")).toBe(false);
    for (const name of PAYMENT_SWITCH_NAMES) {
      const toggle = screen.getByRole("switch", { name });
      expect(toggle.getAttribute("aria-invalid")).toBe("false");
      expect(toggle.hasAttribute("aria-describedby")).toBe(false);
    }
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renderizado: submeter sem culinária anuncia o erro e o associa ao Select", async () => {
    render(<GastronomySetupPage businessId="biz-1" businessDataId="bd-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Ativar Gastronomia" }));
    // a mensagem do erro é idêntica ao placeholder do Select — a busca é
    // pelo id do erro, que é único
    const alert = await waitFor(() => {
      const el = document.getElementById(CUISINE_ERROR_ID);
      expect(el).toBeTruthy();
      return el as HTMLElement;
    });
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toBe("Selecione o tipo de culinaria");
    const cuisine = document.getElementById("gastronomy-setup-cuisine");
    expect(cuisine?.getAttribute("aria-invalid")).toBe("true");
    expect(cuisine?.getAttribute("aria-describedby")).toBe(CUISINE_ERROR_ID);
    expect(document.getElementById(CUISINE_ERROR_ID)).toBe(alert);
  });

  it("renderizado: desligar todos os pagamentos anuncia o erro e o associa aos 4 interruptores", async () => {
    render(<GastronomySetupPage businessId="biz-1" businessDataId="bd-1" />);
    for (const name of PAYMENT_SWITCH_NAMES.slice(0, 3)) {
      fireEvent.click(screen.getByRole("switch", { name }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Ativar Gastronomia" }));
    const alert = await waitFor(() => {
      const el = document.getElementById(PAYMENT_ERROR_ID);
      expect(el).toBeTruthy();
      return el as HTMLElement;
    });
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toBe("Selecione ao menos uma forma de pagamento.");
    for (const name of PAYMENT_SWITCH_NAMES) {
      const toggle = screen.getByRole("switch", { name });
      expect(toggle.getAttribute("aria-invalid")).toBe("true");
      expect(toggle.getAttribute("aria-describedby")).toBe(PAYMENT_ERROR_ID);
    }
  });
});
