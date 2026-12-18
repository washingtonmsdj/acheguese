import { describe, expect, it } from "vitest";
import { canCloseRoleMutationDialog } from "../adminRolesMutationState";

// Onda 334 (trecho movido da spec core AdminRolesGrantAckOnda334: core
// nao importa modules — validate:deps).
describe("dialogos de role em voo (onda 334)", () => {
  it("nao fecha enquanto a mutacao esta pendente", () => {
    expect(canCloseRoleMutationDialog(true)).toBe(false);
    expect(canCloseRoleMutationDialog(false)).toBe(true);
  });
});
