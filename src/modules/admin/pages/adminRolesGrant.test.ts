import { describe, expect, it } from "vitest";
import { buildGrantRoleInput, GRANTABLE_ROLES } from "./adminRolesGrant";

const USER_ID = "550e8400-e29b-41d4-a716-446655440000";
const NOW = new Date("2026-12-17T12:00:00.000Z");

describe("buildGrantRoleInput", () => {
  it("monta o input do grantRole existente com expiração e motivo", () => {
    const result = buildGrantRoleInput(
      {
        userId: `  ${USER_ID}  `,
        role: "moderator",
        expiresInDays: "30",
        reason: "  Equipe de moderação  ",
      },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      value: {
        userId: USER_ID,
        role: "moderator",
        expiresAt: "2027-01-16T12:00:00.000Z",
        reason: "Equipe de moderação",
      },
    });
  });

  it("omite expiração e motivo quando vazios (sem expiração)", () => {
    const result = buildGrantRoleInput(
      { userId: USER_ID, role: "admin", expiresInDays: "", reason: "   " },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      value: { userId: USER_ID, role: "admin" },
    });
  });

  it("rejeita alvo que não é UUID (backend exige userId UUID)", () => {
    for (const userId of ["", "maria@exemplo.com", "123"]) {
      const result = buildGrantRoleInput(
        { userId, role: "admin", expiresInDays: "", reason: "" },
        NOW,
      );
      expect(result.ok).toBe(false);
    }
  });

  it("rejeita role fora do contrato do admin-role-rpc", () => {
    for (const role of ["", "support", "professional"]) {
      const result = buildGrantRoleInput(
        { userId: USER_ID, role, expiresInDays: "", reason: "" },
        NOW,
      );
      expect(result.ok).toBe(false);
    }
    expect(GRANTABLE_ROLES.map((option) => option.value)).toEqual([
      "super_admin",
      "admin",
      "moderator",
      "business_owner",
      "driver",
      "user",
    ]);
  });

  it("rejeita prazo inválido", () => {
    for (const expiresInDays of ["0", "-1", "1.5", "3651", "abc"]) {
      const result = buildGrantRoleInput(
        { userId: USER_ID, role: "user", expiresInDays, reason: "" },
        NOW,
      );
      expect(result.ok).toBe(false);
    }
  });

  it("rejeita motivo acima de 500 caracteres", () => {
    const result = buildGrantRoleInput(
      {
        userId: USER_ID,
        role: "user",
        expiresInDays: "",
        reason: "x".repeat(501),
      },
      NOW,
    );
    expect(result.ok).toBe(false);
  });
});
