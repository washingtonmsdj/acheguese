import { describe, expect, it } from "vitest";
import {
  DEFAULT_INVITE_ROLE,
  buildInviteConfirmation,
  findExistingMemberByEmail,
  inviteFailureMessage,
  inviteSuccessMessage,
  isValidInviteEmail,
  normalizeInviteEmail,
} from "../profileInviteFlow";

describe("convite Gestor — fluxo honesto sem aceite (client-only)", () => {
  it("padrão é Membro (menor privilégio), nunca Gestor", () => {
    expect(DEFAULT_INVITE_ROLE).toBe("member");
  });

  it("normaliza e valida e-mail antes de chamar a API", () => {
    expect(normalizeInviteEmail("  Ana@Exemplo.COM ")).toBe("ana@exemplo.com");
    expect(isValidInviteEmail("ana@exemplo.com")).toBe(true);
    expect(isValidInviteEmail("ana@")).toBe(false);
    expect(isValidInviteEmail("sem-arroba")).toBe(false);
    expect(isValidInviteEmail("")).toBe(false);
  });

  it("confirmação declara acesso imediato sem aceite e risco de typo", () => {
    const text = buildInviteConfirmation(" Gestor@Exemplo.com ", "admin");
    expect(text).toContain("gestor@exemplo.com");
    expect(text).toContain("imediatamente");
    expect(text).toContain("sem precisar aceitar");
    expect(text).toContain("letra por letra");
  });

  it("quem já está na equipe é detectado (sem troca silenciosa de papel)", () => {
    const members = [{ email: "Ana@Exemplo.com" }, { email: null }];
    expect(findExistingMemberByEmail(members, " ana@exemplo.com ")).toBe(members[0]);
    expect(findExistingMemberByEmail(members, "outra@exemplo.com")).toBeUndefined();
  });

  it("erro é uniforme e não vaza existência de conta", () => {
    const message = inviteFailureMessage();
    expect(message).not.toMatch(/not found|não encontrado|já existe|owner/i);
    expect(message).toContain("Confira se o e-mail está correto");
  });

  it("sucesso diz acesso liberado, não convite pendente", () => {
    const message = inviteSuccessMessage("ana@exemplo.com", "admin");
    expect(message).toContain("já tem acesso de Gestor");
    expect(message).toContain("nenhum convite de aceite foi enviado");
  });
});
