import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const hook = read("src/core/notifications/useUnifiedNotifications.ts");
const center = read("src/app/components/notifications/NotificationCenter.tsx");
const item = read("src/app/components/notifications/NotificationItem.tsx");

describe("notifications mutation feedback SSOT", () => {
  it("keeps mark-all failure distinct from a valid zero-update result", () => {
    expect(hook).toContain(
      "const markAllAsRead = useCallback(async (): Promise<number | null> => {",
    );
    expect(hook).toContain("if (!requestUserId) return null;");
    expect(hook).toContain('logger.error("Erro ao marcar todas como lidas:", err);');
    expect(hook).toContain("return null;");
    expect(hook).not.toContain(
      'logger.error("Erro ao marcar todas como lidas:", err);\n      return 0;',
    );
  });

  it("does not swallow inbox mutation failures", () => {
    // Estado de mutação amarrado ao dono (325B): o erro existe e só é
    // publicado para a conta que executou a ação.
    expect(center).toContain("mutationError: string | null;");
    expect(center).toContain(
      "mutationState.ownerUserId === ownerUserId",
    );
    expect(center).toContain(
      "if (actionOwnerUserId !== activeOwnerRef.current) return;",
    );
    expect(center).toContain("const updatedCount = await markAllAsRead();");
    expect(center).toContain("if (updatedCount === null)");
    expect(center).toContain("const marked = await markAsRead(notificationId);");
    expect(center).toContain("if (!marked)");
    expect(center).toContain("const deleted = await deleteNotification(notificationId);");
    expect(center).toContain("if (!deleted)");
  });

  it("surfaces mutation failure through an accessible local alert", () => {
    expect(center).toContain("{mutationError ? (");
    expect(center).toContain('role="alert"');
    expect(center).toContain("<p>{mutationError}</p>");
    expect(center).toContain("border-territory-error/30");
    expect(center).toContain("bg-territory-error/10");
    expect(center).toContain("text-territory-error");
    expect(center).toContain("enableToast: false");
  });

  it("keeps inbox action controls at the canonical mobile touch-target size", () => {
    expect(item).toContain(
      'className="h-11 w-11 text-territory-muted hover:bg-territory-raised hover:text-territory-ink"',
    );
    expect(item).not.toContain(
      'className="h-8 w-8 text-territory-muted hover:bg-territory-raised hover:text-territory-ink"',
    );
    expect(item).toContain('aria-label="Marcar notificação como lida"');
    expect(item).toContain('aria-label="Remover notificação"');
  });
});
