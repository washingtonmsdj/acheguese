import { describe, expect, it } from "vitest";
import {
  friendlyGroupJoinError,
  resolveGroupJoinAction,
} from "./groupJoinPolicy";

describe("resolveGroupJoinAction (onda 328B)", () => {
  it("grupo aberto permite entrada direta", () => {
    const action = resolveGroupJoinAction("open");
    expect(action.canJoinDirectly).toBe(true);
    expect(action.blockedMessage).toBeNull();
  });

  it("aprovação não promete solicitação que não existe", () => {
    const action = resolveGroupJoinAction("approval");
    expect(action.canJoinDirectly).toBe(false);
    expect(action.buttonLabel).not.toMatch(/solicitar|entrar/i);
    expect(action.blockedMessage).toMatch(/aprovação/i);
  });

  it("convite não oferece entrada direta", () => {
    const action = resolveGroupJoinAction("invite");
    expect(action.canJoinDirectly).toBe(false);
    expect(action.buttonLabel).toMatch(/convite/i);
    expect(action.blockedMessage).toMatch(/convite/i);
  });

  it("política ausente/desconhecida é fail-closed", () => {
    for (const policy of [null, undefined, "", "qualquer"]) {
      expect(resolveGroupJoinAction(policy).canJoinDirectly).toBe(false);
    }
  });
});

describe("friendlyGroupJoinError (onda 328B)", () => {
  it("traduz os códigos do servidor, sem vazar código cru", () => {
    expect(friendlyGroupJoinError("group_is_not_open_for_direct_join")).toMatch(
      /aprovação ou convite/i,
    );
    expect(friendlyGroupJoinError("verified_residence_required")).toMatch(
      /residência/i,
    );
    expect(friendlyGroupJoinError("group_join_rate_limit_exceeded")).toMatch(
      /muitos grupos/i,
    );
  });

  it("erro desconhecido vira mensagem genérica acionável", () => {
    const message = friendlyGroupJoinError("duplicate key value xyz");
    expect(message).not.toMatch(/duplicate key/);
    expect(message).toMatch(/tentar novamente|tente novamente/i);
  });
});
