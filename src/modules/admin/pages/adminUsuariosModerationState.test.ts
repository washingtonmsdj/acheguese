import { describe, expect, it } from "vitest";

import {
  canCloseSuspendDialog,
  canStartModeration,
  canSubmitSuspend,
  collectPendingModerationTargets,
  isModerationTargetPending,
} from "./adminUsuariosModerationState";

describe("adminUsuariosModerationState (onda 333A)", () => {
  it("coleta só alvos em voo, sem duplicado nem vazio", () => {
    expect(
      collectPendingModerationTargets([
        { isPending: true, targetId: "u1" },
        { isPending: false, targetId: "u2" },
        { isPending: true, targetId: "u1" },
        { isPending: true, targetId: "  " },
        { isPending: true, targetId: null },
        { isPending: true },
      ]),
    ).toEqual(["u1"]);
  });

  it("alvo em voo não recebe outra ação; outro usuário segue livre", () => {
    const pending = ["u1"];
    expect(isModerationTargetPending(pending, "u1")).toBe(true);
    expect(canStartModeration(pending, "u1")).toBe(false);
    expect(canStartModeration(pending, "u2")).toBe(true);
    expect(canStartModeration(pending, "")).toBe(false);
    expect(canStartModeration(pending, null)).toBe(false);
  });

  it("diálogo de suspensão não fecha durante o voo", () => {
    expect(canCloseSuspendDialog(true)).toBe(false);
    expect(canCloseSuspendDialog(false)).toBe(true);
  });

  it("submit exige motivo, alvo livre e nada em voo", () => {
    const base = { isPending: false, reason: "violação", targetId: "u1", pendingTargets: [] as string[] };
    expect(canSubmitSuspend(base)).toBe(true);
    expect(canSubmitSuspend({ ...base, isPending: true })).toBe(false);
    expect(canSubmitSuspend({ ...base, reason: "   " })).toBe(false);
    expect(canSubmitSuspend({ ...base, targetId: null })).toBe(false);
    expect(canSubmitSuspend({ ...base, pendingTargets: ["u1"] })).toBe(false);
    expect(canSubmitSuspend({ ...base, pendingTargets: ["u2"] })).toBe(true);
  });
});
