import { describe, expect, it } from "vitest";
import {
  adminUsuariosListTitle,
  adminUsuariosStatDisplay,
  resolveAdminUsuariosReadState,
} from "./adminUsuariosReadState";

describe("adminUsuariosReadState (onda 324A)", () => {
  it("carga e erro sem dado provado nunca afirmam 0 nem quantidade", () => {
    const loading = resolveAdminUsuariosReadState({
      hasData: false,
      isLoading: true,
      isError: false,
    });
    const error = resolveAdminUsuariosReadState({
      hasData: false,
      isLoading: false,
      isError: true,
    });

    expect(loading).toBe("loading");
    expect(error).toBe("error");
    expect(adminUsuariosStatDisplay(false, 0)).toBe("—");
    expect(adminUsuariosListTitle(loading, 0)).toBe("Carregando...");
    expect(adminUsuariosListTitle(error, 0)).toBe(
      "Não foi possível carregar",
    );
  });

  it("erro com dado provado mantém contadores, marcados desatualizados", () => {
    const stale = resolveAdminUsuariosReadState({
      hasData: true,
      isLoading: false,
      isError: true,
    });

    expect(stale).toBe("stale");
    expect(adminUsuariosStatDisplay(true, 7)).toBe("7");
    expect(adminUsuariosListTitle(stale, 7)).toBe(
      "7 usuário(s) (desatualizado)",
    );
  });

  it("leitura provada vazia afirma 0 real", () => {
    const ready = resolveAdminUsuariosReadState({
      hasData: true,
      isLoading: false,
      isError: false,
    });

    expect(ready).toBe("ready");
    expect(adminUsuariosStatDisplay(true, 0)).toBe("0");
    expect(adminUsuariosListTitle(ready, 0)).toBe("0 usuário(s)");
  });
});
