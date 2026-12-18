import { describe, expect, it } from "vitest";
import {
  nextAdminVerificationsOffset,
  resolveAdminVerificationsSectionState,
} from "./adminVerificationsState";

describe("adminVerificationsState (onda 302A)", () => {
  it("erro sem dado provado é erro, nunca vazio", () => {
    expect(
      resolveAdminVerificationsSectionState({
        isLoading: false,
        isError: true,
        hasData: false,
        itemCount: 0,
      }),
    ).toBe("error");
  });
  it("erro com dado é stale; vazio só provado", () => {
    expect(
      resolveAdminVerificationsSectionState({
        isLoading: false,
        isError: true,
        hasData: true,
        itemCount: 3,
      }),
    ).toBe("stale");
    expect(
      resolveAdminVerificationsSectionState({
        isLoading: false,
        isError: false,
        hasData: true,
        itemCount: 0,
      }),
    ).toBe("empty");
    expect(
      resolveAdminVerificationsSectionState({
        isLoading: true,
        isError: false,
        hasData: false,
        itemCount: 0,
      }),
    ).toBe("loading");
  });
  it("pagina até o total provado, sem truncar em silêncio", () => {
    expect(nextAdminVerificationsOffset({ loadedCount: 100, total: 250 })).toBe(100);
    expect(nextAdminVerificationsOffset({ loadedCount: 250, total: 250 })).toBeUndefined();
    expect(nextAdminVerificationsOffset({ loadedCount: 0, total: 0 })).toBeUndefined();
  });
});
