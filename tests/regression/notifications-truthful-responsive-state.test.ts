import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readProjectFile(path: string): string {
  return readFileSync(resolve(path), "utf8");
}

describe("Notifications active MVP surface", () => {
  it("does not present a failed inbox read as an empty inbox", () => {
    const center = readProjectFile(
      "src/app/components/notifications/NotificationCenter.tsx",
    );

    expect(center).toContain("error,");
    expect(center).toContain("refresh,");
    expect(center).toContain(") : error ? (");
    expect(center).toContain("Não foi possível carregar suas notificações");
    expect(center).toContain("Pode haver avisos que você ainda não viu.");
    expect(center).toContain("onClick={() => void refresh()}");
    expect(center).toContain("Tentar novamente");
  });

  it("keeps long notification text inside narrow screens", () => {
    const item = readProjectFile(
      "src/app/components/notifications/NotificationItem.tsx",
    );

    expect(item).toContain("min-w-0");
    expect(item).toMatch(/break-words|overflow-wrap/);
  });
});
