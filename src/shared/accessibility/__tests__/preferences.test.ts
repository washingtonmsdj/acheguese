import { describe, expect, it, vi } from "vitest";
import {
  ACCESSIBILITY_STORAGE_KEYS,
  applyAccessibilityPreferences,
  persistAccessibilityFontSize,
  persistAccessibilityHighContrast,
  readAccessibilityPreferences,
  subscribeAccessibilityPreferences,
  ACCESSIBILITY_PREFERENCES_CHANGED_EVENT,
} from "@/shared/accessibility/preferences";

describe("accessibility preferences", () => {
  it("reads canonical persisted preferences and rejects invalid font sizes", () => {
    const validStorage = {
      getItem: vi.fn((key: string) => {
        if (key === ACCESSIBILITY_STORAGE_KEYS.highContrast) return "true";
        if (key === ACCESSIBILITY_STORAGE_KEYS.fontSize) return "extra-large";
        return null;
      }),
      setItem: vi.fn(),
    };

    expect(readAccessibilityPreferences(validStorage)).toEqual({
      isHighContrast: true,
      fontSize: "extra-large",
    });

    const invalidStorage = {
      getItem: vi.fn((key: string) =>
        key === ACCESSIBILITY_STORAGE_KEYS.fontSize ? "giant" : null,
      ),
      setItem: vi.fn(),
    };

    expect(readAccessibilityPreferences(invalidStorage)).toEqual({
      isHighContrast: false,
      fontSize: "normal",
    });
  });

  it("applies the same body classes for lean and provider runtimes", () => {
    const classList = {
      toggle: vi.fn(),
      remove: vi.fn(),
      add: vi.fn(),
    };

    applyAccessibilityPreferences(
      { classList: classList as unknown as DOMTokenList },
      { isHighContrast: true, fontSize: "large" },
    );

    expect(classList.toggle).toHaveBeenCalledWith(
      "accessibility-high-contrast",
      true,
    );
    expect(classList.remove).toHaveBeenCalledWith(
      "accessibility-font-large",
      "accessibility-font-extra-large",
    );
    expect(classList.add).toHaveBeenCalledWith("accessibility-font-large");
  });

  it("notifies only on accessibility keys (and clear) from other tabs", () => {
    const listeners = new Map<
      string,
      (event: { key: string | null }) => void
    >();
    const target = {
      addEventListener: vi.fn(
        (type: string, fn: (event: { key: string | null }) => void) => {
          listeners.set(type, fn);
        },
      ),
      removeEventListener: vi.fn(),
    };
    const listener = (event: { key: string | null }) =>
      listeners.get("storage")?.(event);
    const onChange = vi.fn();

    const unsubscribe = subscribeAccessibilityPreferences(
      onChange,
      target as never,
    );
    expect(target.addEventListener).toHaveBeenCalledWith(
      "storage",
      expect.any(Function),
    );

    listener({ key: "acheguese-theme" });
    expect(onChange).not.toHaveBeenCalled();
    listener({ key: ACCESSIBILITY_STORAGE_KEYS.fontSize });
    listener({ key: ACCESSIBILITY_STORAGE_KEYS.highContrast });
    listener({ key: null });
    expect(onChange).toHaveBeenCalledTimes(3);

    // Mesma aba: o evento proprio tambem notifica (storage nao dispara
    // na aba que escreveu).
    listeners.get(ACCESSIBILITY_PREFERENCES_CHANGED_EVENT)?.({ key: null });
    expect(onChange).toHaveBeenCalledTimes(4);

    unsubscribe();
    expect(target.removeEventListener).toHaveBeenCalledWith(
      "storage",
      expect.any(Function),
    );
    expect(target.removeEventListener).toHaveBeenCalledWith(
      ACCESSIBILITY_PREFERENCES_CHANGED_EVENT,
      expect.any(Function),
    );
  });

  it("persisting notifies same-tab subscribers through the window event", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeAccessibilityPreferences(onChange);
    try {
      persistAccessibilityHighContrast(true);
      persistAccessibilityFontSize("large");
      expect(onChange).toHaveBeenCalledTimes(2);
      expect(readAccessibilityPreferences()).toEqual({
        isHighContrast: true,
        fontSize: "large",
      });
    } finally {
      unsubscribe();
      window.localStorage.clear();
    }
  });

  it("writes only through the canonical storage keys", () => {
    const storage = {
      getItem: vi.fn(),
      setItem: vi.fn(),
    };

    persistAccessibilityHighContrast(true, storage);
    persistAccessibilityFontSize("extra-large", storage);

    expect(storage.setItem).toHaveBeenNthCalledWith(
      1,
      ACCESSIBILITY_STORAGE_KEYS.highContrast,
      "true",
    );
    expect(storage.setItem).toHaveBeenNthCalledWith(
      2,
      ACCESSIBILITY_STORAGE_KEYS.fontSize,
      "extra-large",
    );
  });
});
