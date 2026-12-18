import { describe, expect, it } from "vitest";

import { buildAdminRoleSummaries } from "../AdminProfileGovernanceUtils";

// Onda 348A: getUserRoles devolve só nomes de roles válidos (string[]).
// O detalhe fabricava id "role" para todos (chave React duplicada),
// isActive/grantedAt/expiresAt sem fonte e "member" para role ausente.
describe("buildAdminRoleSummaries (onda 348A)", () => {
  it("preserva só o nome provado, sem id/estado/datas inventados", () => {
    expect(buildAdminRoleSummaries(["admin", "moderator"])).toEqual([
      { role: "admin" },
      { role: "moderator" },
    ]);
  });

  it("deduplica preservando a ordem (chave do badge é o próprio role)", () => {
    expect(buildAdminRoleSummaries(["user", "admin", "user"])).toEqual([
      { role: "user" },
      { role: "admin" },
    ]);
  });

  it("entrada inválida não vira 'member' nem é normalizada para um role real", () => {
    expect(
      buildAdminRoleSummaries(["", " admin ", null, 42, { role: "admin" }, undefined]),
    ).toEqual([]);
  });

  it("sem roles é vazio provado; role desconhecido é exibido como veio", () => {
    expect(buildAdminRoleSummaries([])).toEqual([]);
    expect(buildAdminRoleSummaries(["custom_role"])).toEqual([{ role: "custom_role" }]);
  });
});
