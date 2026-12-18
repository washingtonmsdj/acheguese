import { beforeEach, describe, expect, it } from "vitest";

import { GEOLOCATION_RUNTIME } from "./geolocation";
import {
  clearSensitiveLocalStateOnSignOut,
  DELIVERY_DESTINATION_STORAGE_KEY,
  SEARCH_HISTORY_SCOPED_STORAGE_PREFIX,
  SEARCH_HISTORY_STORAGE_KEY,
} from "./sensitiveLocalStorage";

describe("clearSensitiveLocalStateOnSignOut (onda282 conta/perfil)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("remove histórico de busca global e por escopo, endereço de entrega e cache de GPS", () => {
    window.localStorage.setItem(SEARCH_HISTORY_STORAGE_KEY, '["farmácia"]');
    window.localStorage.setItem(
      `${SEARCH_HISTORY_SCOPED_STORAGE_PREFIX}community:abc`,
      '["creche"]',
    );
    window.localStorage.setItem(
      `${SEARCH_HISTORY_SCOPED_STORAGE_PREFIX}territory:xyz`,
      '["posto"]',
    );
    window.localStorage.setItem(
      DELIVERY_DESTINATION_STORAGE_KEY,
      JSON.stringify({ street: "Rua A", number: "10", reference: "portão azul" }),
    );
    window.localStorage.setItem(
      GEOLOCATION_RUNTIME.cacheKey,
      JSON.stringify({ latitude: -12.97, longitude: -38.5 }),
    );

    clearSensitiveLocalStateOnSignOut();

    expect(window.localStorage.getItem(SEARCH_HISTORY_STORAGE_KEY)).toBeNull();
    expect(
      window.localStorage.getItem(
        `${SEARCH_HISTORY_SCOPED_STORAGE_PREFIX}community:abc`,
      ),
    ).toBeNull();
    expect(
      window.localStorage.getItem(
        `${SEARCH_HISTORY_SCOPED_STORAGE_PREFIX}territory:xyz`,
      ),
    ).toBeNull();
    expect(
      window.localStorage.getItem(DELIVERY_DESTINATION_STORAGE_KEY),
    ).toBeNull();
    expect(window.localStorage.getItem(GEOLOCATION_RUNTIME.cacheKey)).toBeNull();
  });

  it("preserva preferências do aparelho que não são dado da conta", () => {
    window.localStorage.setItem("lgpd-consent", "{}");
    window.localStorage.setItem("theme", "dark");
    window.localStorage.setItem(SEARCH_HISTORY_STORAGE_KEY, '["mercado"]');

    clearSensitiveLocalStateOnSignOut();

    expect(window.localStorage.getItem("lgpd-consent")).toBe("{}");
    expect(window.localStorage.getItem("theme")).toBe("dark");
    expect(window.localStorage.getItem(SEARCH_HISTORY_STORAGE_KEY)).toBeNull();
  });
});
