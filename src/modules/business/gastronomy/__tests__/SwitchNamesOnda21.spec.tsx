import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { fireEvent, render, screen } from "@testing-library/react";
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
const PIZZA_PANEL = `${BASE}/niches/pizzaria/components/PizzaAdminPanel.tsx`;

const walkTsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walkTsx(full);
    return entry.name.endsWith(".tsx") && !full.includes("__tests__") ? [full] : [];
  });

const switchBlocks = (source: string): string[] =>
  [...source.matchAll(/<Switch\b[\s\S]*?\/>/g)].map((m) => m[0]);

/**
 * Onda 21 — interruptores (Switch) sem nome acessível.
 *
 * As ondas 5–20 fecharam tamanho, nomes de botões/campos, `alt`, teclado,
 * expansão, localização atual e a seleção da nota. Faltava o NOME dos
 * interruptores binários da gestão: um `role="switch"` sem nome é anunciado
 * pelo leitor de tela só como "interruptor, ligado/desligado".
 *
 * Defeitos medidos nesta onda (17 interruptores renderizados sem nome):
 * - `GastronomySetupPage`: os 13 interruptores (3 modos de atendimento,
 *   6 recursos, 4 formas de pagamento) tinham o rótulo visível num `<p>`
 *   solto — sem `<Label htmlFor>` e sem `id`/`aria-label` no Switch.
 * - `PizzaAdminPanel`: os 4 interruptores de disponibilidade das listas
 *   (tamanho/sabor/borda/massa) tinham o nome do item num `<span>` irmão,
 *   sem associação nenhuma.
 *
 * Nomeados e sem toque (provados na varredura): DeliveryAreaForm,
 * BusinessHoursForm, ExceptionsManager e OperationConfigForm (Label
 * htmlFor + id), CategoryForm/ItemFormFields/ItemFormMetadataFields
 * (FormLabel + FormControl do formulário compartilhado) e ItemCard
 * (aria-label explícito — o precedente seguido no PizzaAdminPanel).
 */
describe("onda 21 — todo Switch da gestão tem nome acessível", () => {
  it("setup: os 3 mapas ligam Label htmlFor ao id do Switch pelo campo", () => {
    const source = read(SETUP_PAGE);
    expect(source.match(/htmlFor=\{`gastronomy-setup-\$\{field\}`\}/g)).toHaveLength(3);
    expect(source.match(/id=\{`gastronomy-setup-\$\{field\}`\}/g)).toHaveLength(3);
    // o rótulo visível não é mais um <p> solto em nenhuma das 3 listas
    expect(source).not.toContain('<p className="text-sm font-medium">{label}</p>');
  });

  it("setup renderizado: os 13 interruptores são achados pelo nome visível", () => {
    render(<GastronomySetupPage businessId="biz-1" businessDataId="bd-1" />);
    const expectedNames = [
      // Modos de Atendimento
      "Delivery",
      "Retirada",
      "No local",
      // Recursos e Facilidades
      "Aceita reservas",
      "Estacionamento",
      "Wi-Fi",
      "Acessibilidade",
      "Espaco kids",
      "Musica ao vivo",
      // Entrega e Pagamento
      "Aceitar PIX",
      "Aceitar dinheiro",
      "Aceitar cartao na entrega/retirada",
      "Aceitar link de pagamento",
    ];
    expect(screen.getAllByRole("switch")).toHaveLength(13);
    for (const name of expectedNames) {
      expect(screen.getByRole("switch", { name })).toBeTruthy();
    }
  });

  it("setup renderizado: clicar no rótulo alterna o interruptor (associação real)", () => {
    render(<GastronomySetupPage businessId="biz-1" businessDataId="bd-1" />);
    const delivery = screen.getByRole("switch", { name: "Delivery" });
    expect(delivery.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByText("Delivery"));
    expect(delivery.getAttribute("aria-checked")).toBe("true");
  });

  it("pizzaria: os 4 interruptores de disponibilidade ganham aria-label com o nome do item", () => {
    const source = read(PIZZA_PANEL);
    for (const variable of ["size", "flavor", "edge", "dough"]) {
      expect(source).toContain(
        `aria-label={\`\${${variable}.is_available ? "Desativar" : "Ativar"} disponibilidade de \${${variable}.name}\`}`,
      );
    }
  });

  it("varredura permanente: inventário de arquivos com Switch e mecanismo de nome", () => {
    const files = walkTsx(resolve(process.cwd(), BASE)).filter((file) =>
      readFileSync(file, "utf8").includes("<Switch"),
    );
    const inventory = files
      .map((file) => file.replace(`${resolve(process.cwd())}/`, ""))
      .sort();
    expect(inventory).toEqual([
      `${BASE}/components/delivery/DeliveryAreaForm.tsx`,
      `${BASE}/components/hours/BusinessHoursForm.tsx`,
      `${BASE}/components/hours/ExceptionsManager.tsx`,
      `${BASE}/components/hours/OperationConfigForm.tsx`,
      `${BASE}/components/menu/CategoryForm.tsx`,
      `${BASE}/components/menu/ItemCard.tsx`,
      `${BASE}/components/menu/ItemFormFields.tsx`,
      `${BASE}/components/menu/ItemFormMetadataFields.tsx`,
      `${BASE}/niches/pizzaria/components/PizzaAdminPanel.tsx`,
      `${BASE}/pages/GastronomySetupPage.tsx`,
    ]);
    const counts = Object.fromEntries(
      inventory.map((file) => [file, switchBlocks(read(file)).length]),
    );
    expect(counts).toEqual({
      [`${BASE}/components/delivery/DeliveryAreaForm.tsx`]: 1,
      [`${BASE}/components/hours/BusinessHoursForm.tsx`]: 1,
      [`${BASE}/components/hours/ExceptionsManager.tsx`]: 1,
      [`${BASE}/components/hours/OperationConfigForm.tsx`]: 6,
      [`${BASE}/components/menu/CategoryForm.tsx`]: 1,
      [`${BASE}/components/menu/ItemCard.tsx`]: 1,
      [`${BASE}/components/menu/ItemFormFields.tsx`]: 1,
      [`${BASE}/components/menu/ItemFormMetadataFields.tsx`]: 6,
      [`${BASE}/niches/pizzaria/components/PizzaAdminPanel.tsx`]: 11,
      [`${BASE}/pages/GastronomySetupPage.tsx`]: 3,
    });
  });

  it("varredura permanente: cada Switch é nomeado por aria-label, Label htmlFor ou FormControl", () => {
    // Arquivos do formulário compartilhado: FormLabel + FormControl dão o
    // nome (o FormControl atribui o id e o FormLabel aponta pra ele).
    const formFiles = new Set([
      `${BASE}/components/menu/CategoryForm.tsx`,
      `${BASE}/components/menu/ItemFormFields.tsx`,
      `${BASE}/components/menu/ItemFormMetadataFields.tsx`,
    ]);
    const files = walkTsx(resolve(process.cwd(), BASE)).filter((file) =>
      readFileSync(file, "utf8").includes("<Switch"),
    );
    for (const file of files) {
      const relative = file.replace(`${resolve(process.cwd())}/`, "");
      const source = readFileSync(file, "utf8");
      const blocks = switchBlocks(source);
      blocks.forEach((block, index) => {
        if (block.includes("aria-label")) return;
        const idMatch = block.match(/id=(?:"([^"]+)"|\{`([^`]+)`\}|\{"([^"]+)"\})/);
        if (idMatch) {
          const id = idMatch[1] ?? idMatch[2] ?? idMatch[3];
          expect(
            source.includes(`htmlFor="${id}"`) || source.includes(`htmlFor={\`${id}\`}`),
            `${relative} bloco ${index}: id "${id}" sem Label htmlFor correspondente`,
          ).toBe(true);
          return;
        }
        expect(
          formFiles.has(relative),
          `${relative} bloco ${index}: Switch sem aria-label, sem id rotulado e fora do formulário compartilhado`,
        ).toBe(true);
      });
    }
  });
});
