import { describe, expect, it, vi } from "vitest";
import {
  parseTerritorialGroupForm,
  resolveTerritorialGroupToggle,
  runTerritorialGroupUpdate,
  TerritorialGroupMembersUpdateError,
} from "./TerritorialGroupForm.model";

const base = {
  name: "Orla Norte",
  slug: "orla-norte",
  description: "Descricao",
  anchorCityId: "city-1",
  selectedDistricts: ["d1", "d2"],
  mode: "update" as const,
};

describe("parseTerritorialGroupForm (onda 335A)", () => {
  it("limpar a descricao na edicao grava null, nao undefined", () => {
    const parsed = parseTerritorialGroupForm({ ...base, description: "  " });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.payload.description).toBeNull();
  });

  it("descricao vazia na criacao continua undefined", () => {
    const parsed = parseTerritorialGroupForm({
      ...base,
      mode: "create",
      description: "",
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.payload.description).toBeUndefined();
  });

  it("recusa slug nao canonico que passava pelo trim", () => {
    for (const slug of ["---", "-orla", "orla-", "orla--norte", "Orla Norte"]) {
      expect(parseTerritorialGroupForm({ ...base, slug }).ok).toBe(false);
    }
    expect(parseTerritorialGroupForm(base).ok).toBe(true);
  });

  it("deduplica bairros e recusa selecao vazia", () => {
    const parsed = parseTerritorialGroupForm({
      ...base,
      selectedDistricts: ["d1", "d1", "", "d2"],
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.payload.member_location_ids).toEqual(["d1", "d2"]);
    expect(
      parseTerritorialGroupForm({ ...base, selectedDistricts: [] }).ok,
    ).toBe(false);
  });
});

describe("resolveTerritorialGroupToggle (onda 335A)", () => {
  it("so active/inactive alternam; desconhecido nao ativa", () => {
    expect(resolveTerritorialGroupToggle("active")).toBe("deactivate");
    expect(resolveTerritorialGroupToggle("inactive")).toBe("activate");
    for (const status of ["pending", "archived", "", "ACTIVE"]) {
      expect(resolveTerritorialGroupToggle(status)).toBeNull();
    }
  });
});

describe("runTerritorialGroupUpdate (onda 335A)", () => {
  it("sucesso so com os dois acks", async () => {
    const updateData = vi.fn(async () => undefined);
    const replaceMembers = vi.fn(async () => undefined);
    await runTerritorialGroupUpdate({ updateData, replaceMembers });
    expect(updateData).toHaveBeenCalledTimes(1);
    expect(replaceMembers).toHaveBeenCalledTimes(1);
  });

  it("falha nos bairros apos dados salvos vira erro parcial marcado", async () => {
    await expect(
      runTerritorialGroupUpdate({
        updateData: async () => undefined,
        replaceMembers: async () => {
          throw new Error("bairro invalido");
        },
      }),
    ).rejects.toBeInstanceOf(TerritorialGroupMembersUpdateError);
  });

  it("falha nos dados nao tenta bairros nem marca parcial", async () => {
    const replaceMembers = vi.fn(async () => undefined);
    await expect(
      runTerritorialGroupUpdate({
        updateData: async () => {
          throw new Error("slug duplicado");
        },
        replaceMembers,
      }),
    ).rejects.toThrow("slug duplicado");
    expect(replaceMembers).not.toHaveBeenCalled();
  });
});
