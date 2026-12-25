import { describe, expect, it } from "vitest";
import {
  DEFAULT_BLOCKED_OPPORTUNITY_MESSAGE,
  resolveCreatePostPublicationPermissionError,
} from "./CreatePostModal.permissions";

describe("resolveCreatePostPublicationPermissionError", () => {
  it("permite post comum quando create_post esta liberado", () => {
    expect(
      resolveCreatePostPublicationPermissionError({
        intent: "discussao",
        canCreatePost: true,
        canCreateAlert: false,
        canCreateIssue: false,
      }),
    ).toBeNull();
  });

  it("bloqueia qualquer publicacao quando create_post esta negado", () => {
    expect(
      resolveCreatePostPublicationPermissionError({
        intent: "discussao",
        canCreatePost: false,
        canCreateAlert: true,
        canCreateIssue: true,
        blockedPostMessage: "sem permissao para publicar",
      }),
    ).toBe("sem permissao para publicar");
  });

  it("bloqueia alerta quando create_alert esta negado", () => {
    expect(
      resolveCreatePostPublicationPermissionError({
        intent: "alerta_urgente",
        canCreatePost: true,
        canCreateAlert: false,
        canCreateIssue: true,
        blockedAlertMessage: "sem permissao para alerta",
      }),
    ).toBe("sem permissao para alerta");
  });

  it("bloqueia problema urbano quando create_issue esta negado", () => {
    expect(
      resolveCreatePostPublicationPermissionError({
        intent: "reportar_problema",
        canCreatePost: true,
        canCreateAlert: true,
        canCreateIssue: false,
        blockedIssueMessage: "sem permissao para problema",
      }),
    ).toBe("sem permissao para problema");
  });

  // Oportunidade esta pausada no MVP: o bloqueio precisa existir ANTES da
  // publicacao (botao desabilitado + motivo no rodape), nao como toast de
  // erro seguido do fluxo de sucesso que limpa rascunho/form e fecha o modal.
  it("bloqueia oportunidade pausada mesmo com create_post liberado", () => {
    expect(
      resolveCreatePostPublicationPermissionError({
        intent: "oportunidade",
        canCreatePost: true,
        canCreateAlert: true,
        canCreateIssue: true,
      }),
    ).toBe(DEFAULT_BLOCKED_OPPORTUNITY_MESSAGE);
  });

  it("nao bloqueia edicao de post existente com intent oportunidade", () => {
    expect(
      resolveCreatePostPublicationPermissionError({
        intent: "oportunidade",
        canCreatePost: true,
        canCreateAlert: false,
        canCreateIssue: false,
        isEditing: true,
      }),
    ).toBeNull();
  });
});
