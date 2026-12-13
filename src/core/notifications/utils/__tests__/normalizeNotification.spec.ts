import { describe, expect, it } from "vitest";
import { normalizeNotification } from "../normalizeNotification";

describe("normalizeNotification dates", () => {
  it("keeps valid ISO dates", () => {
    const n = normalizeNotification({
      id: "1",
      created_at: "2026-12-12T10:00:00.000Z",
      read_at: "2026-12-12T11:00:00.000Z",
    });
    expect(n.created_at).toBe("2026-12-12T10:00:00.000Z");
    expect(n.read_at).toBe("2026-12-12T11:00:00.000Z");
  });

  it("drops invalid dates instead of crashing date formatting", () => {
    const n = normalizeNotification({
      id: "2",
      created_at: "not-a-date",
      updated_at: "",
      deleted_at: "32/13/2026",
      read_at: 12345,
    });
    expect(n.created_at).toBe("");
    expect(n.updated_at).toBeUndefined();
    expect(n.deleted_at).toBeNull();
    expect(n.read_at).toBeUndefined();
  });

  it("treats missing created_at as empty, never undefined", () => {
    expect(normalizeNotification({ id: "3" }).created_at).toBe("");
  });
});
