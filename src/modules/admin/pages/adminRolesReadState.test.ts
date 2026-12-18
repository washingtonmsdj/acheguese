import { describe, expect, it } from "vitest";
import {
  activeRolesPercent,
  roleStatDisplay,
  rolesListState,
} from "./adminRolesReadState";

describe("adminRolesReadState (onda 319A)", () => {
  it("lista: carga e erro nunca sao vazio", () => {
    expect(rolesListState({ isLoading: true, isError: false, itemCount: undefined })).toBe("loading");
    expect(rolesListState({ isLoading: false, isError: true, itemCount: undefined })).toBe("error");
    // Sem dados e sem flag (query nao concluida): nao afirma vazio.
    expect(rolesListState({ isLoading: false, isError: false, itemCount: undefined })).toBe("error");
  });

  it("lista: vazio so provado, pronta com itens", () => {
    expect(rolesListState({ isLoading: false, isError: false, itemCount: 0 })).toBe("empty");
    expect(rolesListState({ isLoading: false, isError: false, itemCount: 3 })).toBe("ready");
  });

  it("contador: travessao ate ler, zero real depois de ler", () => {
    expect(roleStatDisplay(false, undefined)).toBe("—");
    expect(roleStatDisplay(false, 0)).toBe("—");
    expect(roleStatDisplay(true, undefined)).toBe("0"); // byRole sem a chave
    expect(roleStatDisplay(true, 0)).toBe("0");
    expect(roleStatDisplay(true, 42)).toBe("42");
  });

  it("percentual ativo: null sem stats/total, numero com total", () => {
    expect(activeRolesPercent(undefined)).toBeNull();
    expect(activeRolesPercent({ totalRoles: 0, activeRoles: 0 })).toBeNull();
    expect(activeRolesPercent({ totalRoles: 4, activeRoles: 3 })).toBe(75);
    expect(activeRolesPercent({ totalRoles: 4, activeRoles: 0 })).toBe(0);
  });
});
