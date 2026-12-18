import { describe, expect, it, vi } from "vitest";
import {
  isMobilityBaselineUsable,
  saveChangedMobilityControls,
} from "../adminOperacoesMobilitySave";

/**
 * Salvar do AdminOperacoes (Onda 10 / D25): so o que mudou; meio-salvar
 * nomeia o que persistiu. Antes gravava os dois toggles sempre e o toast
 * generico escondia a metade aplicada (caracterizado na Onda 9).
 */
function makeSetters(failOn?: "mobility" | "motoboy") {
  const calls: string[] = [];
  return {
    calls,
    setMobilityEnabled: vi.fn(async (_id: string, enabled: boolean) => {
      calls.push(`mobility:${enabled}`);
      if (failOn === "mobility") throw new Error("escrita recusada");
    }),
    setMotoboyEnabled: vi.fn(async (_id: string, enabled: boolean) => {
      calls.push(`motoboy:${enabled}`);
      if (failOn === "motoboy") throw new Error("escrita recusada");
    }),
  };
}

describe("saveChangedMobilityControls", () => {
  it("sem mudanca: nenhuma escrita", async () => {
    const setters = makeSetters();
    const result = await saveChangedMobilityControls({
      locationId: "loc-1",
      loaded: { moduleEnabled: true, motoboyEnabled: false },
      next: { moduleEnabled: true, motoboyEnabled: false },
      ...setters,
    });
    expect(setters.calls).toEqual([]);
    expect(result).toEqual({ persisted: [], failed: null, error: null });
  });

  it("so motoboy mudou: nao toca no modulo (nao congela heranca)", async () => {
    const setters = makeSetters();
    const result = await saveChangedMobilityControls({
      locationId: "loc-1",
      loaded: { moduleEnabled: false, motoboyEnabled: false },
      next: { moduleEnabled: false, motoboyEnabled: true },
      ...setters,
    });
    expect(setters.calls).toEqual(["motoboy:true"]);
    expect(result.persisted).toEqual(["modo motoboy"]);
    expect(result.failed).toBeNull();
  });

  it("os dois mudaram: grava modulo depois motoboy", async () => {
    const setters = makeSetters();
    const result = await saveChangedMobilityControls({
      locationId: "loc-1",
      loaded: { moduleEnabled: false, motoboyEnabled: false },
      next: { moduleEnabled: true, motoboyEnabled: true },
      ...setters,
    });
    expect(setters.calls).toEqual(["mobility:true", "motoboy:true"]);
    expect(result.persisted).toEqual([
      "módulo de mobilidade",
      "modo motoboy",
    ]);
  });

  it("falha na 2a escrita: nomeia o que persistiu e o que nao", async () => {
    const setters = makeSetters("motoboy");
    const result = await saveChangedMobilityControls({
      locationId: "loc-1",
      loaded: { moduleEnabled: false, motoboyEnabled: false },
      next: { moduleEnabled: true, motoboyEnabled: true },
      ...setters,
    });
    expect(result.persisted).toEqual(["módulo de mobilidade"]);
    expect(result.failed).toBe("modo motoboy");
    expect(result.error).toBeInstanceOf(Error);
  });

  it("falha na 1a escrita: nada persistiu e nao tenta a 2a", async () => {
    const setters = makeSetters("mobility");
    const result = await saveChangedMobilityControls({
      locationId: "loc-1",
      loaded: { moduleEnabled: false, motoboyEnabled: false },
      next: { moduleEnabled: true, motoboyEnabled: true },
      ...setters,
    });
    expect(setters.calls).toEqual(["mobility:true"]);
    expect(result.persisted).toEqual([]);
    expect(result.failed).toBe("módulo de mobilidade");
  });
});

describe("isMobilityBaselineUsable (baseline AdminOperacoes, Onda 13)", () => {
  const loaded = { locationId: "loc-1", moduleEnabled: true, motoboyEnabled: false };

  it("baseline lido para a localizacao ativa: utilizavel", () => {
    expect(isMobilityBaselineUsable(loaded, "loc-1")).toBe(true);
  });

  it("falha de leitura (baseline invalidado/null): nao salva", () => {
    expect(isMobilityBaselineUsable(null, "loc-1")).toBe(false);
  });

  it("baseline de outra localizacao (troca sem recarga): nao salva", () => {
    expect(isMobilityBaselineUsable(loaded, "loc-2")).toBe(false);
  });

  it("sem localizacao ativa: nao salva", () => {
    expect(isMobilityBaselineUsable(loaded, null)).toBe(false);
  });
});
