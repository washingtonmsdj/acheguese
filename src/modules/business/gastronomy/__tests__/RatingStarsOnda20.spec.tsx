import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ReviewForm } from "../components/ReviewForm";

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: null }),
}));

vi.mock("@/core/media/services/MediaService", () => ({
  mediaService: { uploadMediaAsset: vi.fn() },
}));

vi.mock("@/core/media", () => ({
  resolveMediaAssetSource: () => null,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const REVIEW_FORM = `${BASE}/components/ReviewForm.tsx`;
const REVIEW_PANEL = `${BASE}/components/orders/OrderPublicReviewPanel.tsx`;

const walkTsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walkTsx(full);
    return entry.name.endsWith(".tsx") && !full.includes("__tests__") ? [full] : [];
  });

/**
 * Onda 20 — as estrelas do `ReviewForm` não anunciavam a seleção.
 *
 * As ondas 5–19 fecharam tamanho (44px), nome acessível, `alt`, teclado
 * básico (foco/clique), campos sem nome, estado de expansão
 * (`aria-expanded`, onda 18) e localização atual (`aria-current`,
 * onda 19 — que registrou este defeito como candidato: "o botão da
 * estrela não anuncia a seleção — converter pra radiogroup é refator
 * de widget").
 *
 * O defeito: as 5 estrelas eram <button> simples com
 * `aria-label="N estrelas"` e NENHUM estado programático — sem
 * `aria-checked`, sem `aria-pressed`, sem grupo. A seleção só existia
 * no visual (`fill-warning`); o rótulo textual da nota ("Bom",
 * "Excelente") aparece num <span> ao lado, sem vínculo programático
 * com o widget. Quem usa leitor de tela ouvia "3 estrelas, botão"
 * nas cinco, sem saber qual nota estava escolhida. Defeito menor no
 * mesmo ponto: o plural errado "1 estrelas".
 *
 * Ponto único provado: o `ReviewForm` é o único widget de nota
 * EDITÁVEL do módulo (consumido por `ReviewsSection` e pelo
 * `OrderPublicReviewPanel` ao expandir). As estrelas do painel são
 * decorativas (`aria-hidden="true"`, prévia compacta) — sem toque.
 * Varredura: `fill-warning` (a estrela ativa) só existe no ReviewForm.
 *
 * Correção — padrão WAI-ARIA de radiogroup, só no `ReviewForm`:
 * - contêiner das estrelas com `role="radiogroup"` e nome acessível
 *   "Sua avaliação" (o mesmo texto do <Label> visível);
 * - cada estrela vira `role="radio"` com
 *   `aria-checked={starValue === rating}` e o rótulo no singular/plural
 *   certo ("1 estrela", "2 estrelas"…);
 * - tabindex roving: a estrela selecionada (ou a 1ª, sem seleção) é a
 *   única tabulável; as demais têm tabIndex -1;
 * - teclado do padrão radio: →/↑ e ←/↓ movem foco E seleção, Home/End
 *   vão aos extremos; clique e hover seguem como estavam.
 */

const noopSubmit = () => Promise.resolve();

describe("Onda 20 — estrelas do ReviewForm como radiogroup", () => {
  it("fonte: radiogroup nomeado, radios com aria-checked e tabindex roving", () => {
    const source = read(REVIEW_FORM);
    expect(source).toContain('role="radiogroup"');
    expect(source).toContain('aria-label="Sua avaliação"');
    expect(source).toContain('role="radio"');
    expect(source).toContain("aria-checked={starValue === rating}");
    expect(source).toContain("tabIndex={starValue === tabbableValue ? 0 : -1}");
    expect(source).toContain("const tabbableValue = rating > 0 ? rating : 1;");
  });

  it("fonte: teclado do padrão radio (setas movem foco e seleção, Home/End)", () => {
    const source = read(REVIEW_FORM);
    expect(source).toContain("const handleStarKeyDown =");
    expect(source).toContain('case "ArrowRight":');
    expect(source).toContain('case "ArrowUp":');
    expect(source).toContain('case "ArrowLeft":');
    expect(source).toContain('case "ArrowDown":');
    expect(source).toContain('case "Home":');
    expect(source).toContain('case "End":');
    expect(source).toContain("onKeyDown={(event) => handleStarKeyDown(event, starValue)}");
    expect(source).toContain("starRefs.current[next - 1]?.focus()");
  });

  it("fonte: rótulo no singular para 1 estrela (plural errado corrigido)", () => {
    const source = read(REVIEW_FORM);
    expect(source).toContain('aria-label={starValue === 1 ? "1 estrela" : `${starValue} estrelas`}');
    expect(source).not.toContain("aria-label={`${starValue} estrelas`}");
  });

  it("render: grupo nomeado com 5 radios, nenhum marcado e só a 1ª tabulável", () => {
    render(<ReviewForm onSubmit={noopSubmit} />);

    const group = screen.getByRole("radiogroup", { name: "Sua avaliação" });
    expect(group).toBeTruthy();

    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(5);
    expect(radios.map((radio) => radio.getAttribute("aria-label"))).toEqual([
      "1 estrela",
      "2 estrelas",
      "3 estrelas",
      "4 estrelas",
      "5 estrelas",
    ]);
    for (const radio of radios) {
      expect(radio.getAttribute("aria-checked")).toBe("false");
    }
    expect(radios[0].tabIndex).toBe(0);
    for (const radio of radios.slice(1)) {
      expect(radio.tabIndex).toBe(-1);
    }
  });

  it("render: nota inicial marca o radio certo e ele vira o tabulável", () => {
    render(<ReviewForm initialRating={3} onSubmit={noopSubmit} />);

    const radios = screen.getAllByRole("radio");
    expect(radios[2].getAttribute("aria-checked")).toBe("true");
    expect(radios[2].tabIndex).toBe(0);
    expect(radios[0].tabIndex).toBe(-1);
    // O rótulo textual da nota segue visível ao lado das estrelas.
    expect(screen.getByText("Regular")).toBeTruthy();
  });

  it("render: clique seleciona, anuncia no aria-checked e move o tabulável", () => {
    render(<ReviewForm onSubmit={noopSubmit} />);

    fireEvent.click(screen.getByRole("radio", { name: "4 estrelas" }));

    const radios = screen.getAllByRole("radio");
    expect(radios[3].getAttribute("aria-checked")).toBe("true");
    expect(radios[3].tabIndex).toBe(0);
    for (const radio of radios.filter((_, index) => index !== 3)) {
      expect(radio.getAttribute("aria-checked")).toBe("false");
      expect(radio.tabIndex).toBe(-1);
    }
    expect(screen.getByText("Bom")).toBeTruthy();
  });

  it("render: setas movem foco e seleção juntas; Home/End vão aos extremos", () => {
    render(<ReviewForm initialRating={3} onSubmit={noopSubmit} />);

    const radios = screen.getAllByRole("radio");
    radios[2].focus();
    fireEvent.keyDown(radios[2], { key: "ArrowRight" });
    expect(radios[3].getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(radios[3]);

    fireEvent.keyDown(radios[3], { key: "ArrowLeft" });
    expect(radios[2].getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(radios[2]);

    fireEvent.keyDown(radios[2], { key: "End" });
    expect(radios[4].getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(radios[4]);

    // No extremo, a seta não passa de 5.
    fireEvent.keyDown(radios[4], { key: "ArrowRight" });
    expect(radios[4].getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(radios[4]);

    fireEvent.keyDown(radios[4], { key: "Home" });
    expect(radios[0].getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(radios[0]);
  });

  it("varredura: o único widget de nota editável do módulo é o ReviewForm", () => {
    const base = resolve(process.cwd(), BASE);
    const withActiveStar: string[] = [];
    const withRadiogroup: string[] = [];
    for (const file of walkTsx(base)) {
      const source = readFileSync(file, "utf8");
      const relative = file.slice(base.length + 1);
      if (source.includes("fill-warning")) withActiveStar.push(relative);
      if (source.includes('role="radiogroup"')) withRadiogroup.push(relative);
    }
    expect(withActiveStar).toEqual(["components/ReviewForm.tsx"]);
    expect(withRadiogroup).toEqual(["components/ReviewForm.tsx"]);
  });

  it("varredura: as estrelas do painel do pedido seguem decorativas (aria-hidden)", () => {
    const source = read(REVIEW_PANEL);
    expect(source).toContain('aria-hidden="true"');
    expect(source).not.toContain('role="radio"');
  });
});
