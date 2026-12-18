import { describe, expect, it } from "vitest";

import { resolvePostRelativeTime } from "./postRelativeTime";

describe("resolvePostRelativeTime (onda 348B)", () => {
  it("timestamp válido vira tempo relativo e preserva dateTime", () => {
    const createdAt = new Date(Date.now() - 2 * 3600_000).toISOString();
    const result = resolvePostRelativeTime(createdAt);
    expect(result.label).toContain("há");
    expect(result.dateTime).toBe(createdAt);
  });

  it.each(["lixo", "ontem", "", "   "])(
    "created_at %j não lança nem inventa data",
    (value) => {
      expect(resolvePostRelativeTime(value)).toEqual({
        label: "data não informada",
      });
    },
  );

  it.each([null, undefined, 0, 1735689600000, {}])(
    "created_at não-string %j é desconhecido",
    (value) => {
      expect(resolvePostRelativeTime(value)).toEqual({
        label: "data não informada",
      });
    },
  );

  it("data de calendário impossível (30/02) não rola para outro dia", () => {
    expect(resolvePostRelativeTime("2026-02-30T10:00:00.000Z")).toEqual({
      label: "data não informada",
    });
  });
});
