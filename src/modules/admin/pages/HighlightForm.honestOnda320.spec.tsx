import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HighlightForm } from "./HighlightForm";
import type { TerritorialHighlight } from "@/core/territorial/highlights/types";

const territory = { type: "location" as const, ref_id: "loc-1", label: "Centro" };

function highlight(overrides: Partial<TerritorialHighlight> = {}): TerritorialHighlight {
  return {
    id: "hl-1",
    territory_type: "location",
    territory_ref_id: "loc-1",
    highlight_type: "notice",
    title: "Mutirão",
    position: 2,
    status: "active",
    starts_at: "2026-12-20T15:00:00.000Z",
    ends_at: "2026-12-21T15:00:00.000Z",
    created_at: "2026-12-18T00:00:00.000Z",
    updated_at: "2026-12-18T00:00:00.000Z",
    ...overrides,
  };
}

/** Wall-clock local ("YYYY-MM-DDTHH:MM") de um instante ISO, sem reusar o form. */
function localWallClock(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderForm(initial: TerritorialHighlight | null, onSave = vi.fn()) {
  render(
    <HighlightForm
      defaultTerritory={territory}
      initial={initial}
      onClose={vi.fn()}
      onSave={onSave}
      isSaving={false}
      error={null}
    />,
  );
  return onSave;
}

describe("HighlightForm honesto (onda 320A)", () => {
  it("mostra início/fim no horário local e salvar sem tocar preserva o instante gravado", () => {
    const onSave = renderForm(highlight());

    expect(screen.getByLabelText("Início")).toHaveValue(
      localWallClock("2026-12-20T15:00:00.000Z"),
    );
    expect(screen.getByLabelText("Fim (expiração)")).toHaveValue(
      localWallClock("2026-12-21T15:00:00.000Z"),
    );

    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toMatchObject({
      starts_at: "2026-12-20T15:00:00.000Z",
      ends_at: "2026-12-21T15:00:00.000Z",
      position: 2,
    });
  });

  it("posição limpa não vira 0 inventado: bloqueia com erro declarado", () => {
    const onSave = renderForm(highlight());
    fireEvent.change(screen.getByLabelText("Posição"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/Posição deve ser um número inteiro/)).toBeInTheDocument();
  });

  it.each(["-2", "2.5"])("posição %s é recusada antes de gravar", (value) => {
    const onSave = renderForm(highlight());
    fireEvent.change(screen.getByLabelText("Posição"), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/Posição deve ser um número inteiro/)).toBeInTheDocument();
  });

  it("data gravada inválida é declarada e bloqueia salvar até ser corrigida/limpa", () => {
    const onSave = renderForm(highlight({ starts_at: "nao-e-data" }));

    expect(screen.getByText(/Data gravada inválida/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(onSave).not.toHaveBeenCalled();

    // Limpar conscientemente libera: sem início, sem invenção.
    fireEvent.click(screen.getByRole("button", { name: "Limpar data inválida" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].starts_at).toBeUndefined();
  });

  it("criação válida grava exatamente o digitado", () => {
    const onSave = renderForm(null);
    fireEvent.change(screen.getByLabelText("Título *"), {
      target: { value: "Feira livre" },
    });
    fireEvent.change(screen.getByLabelText("Posição"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Início"), {
      target: { value: "2026-12-20T09:30" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar destaque" }));

    expect(onSave).toHaveBeenCalledTimes(1);
    const input = onSave.mock.calls[0][0];
    expect(input.position).toBe(3);
    expect(localWallClock(input.starts_at)).toBe("2026-12-20T09:30");
    expect(input.ends_at).toBeUndefined();
  });
});
