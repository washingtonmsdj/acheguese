import { afterEach, describe, expect, it, vi } from "vitest";
import { prefersReducedMotion, scrollBehavior } from "./reducedMotion";

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("reducedMotion SSOT", () => {
  it("sem preferencia de reducao, rolagem e suave", () => {
    stubMatchMedia(false);
    expect(prefersReducedMotion()).toBe(false);
    expect(scrollBehavior()).toBe("smooth");
  });

  it("com prefers-reduced-motion, rolagem e imediata", () => {
    stubMatchMedia(true);
    expect(prefersReducedMotion()).toBe(true);
    expect(scrollBehavior()).toBe("auto");
  });

  it("le a preferencia a cada chamada (troca na sessao vale sem recarregar)", () => {
    stubMatchMedia(false);
    expect(scrollBehavior()).toBe("smooth");
    stubMatchMedia(true);
    expect(scrollBehavior()).toBe("auto");
  });
});
