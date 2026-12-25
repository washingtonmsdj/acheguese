import { beforeEach, describe, expect, it, vi } from "vitest";

const STORAGE_KEY = "achegue:last_territory";

async function freshStore() {
  vi.resetModules();
  const mod = await import("./LastTerritoryStore");
  return mod.lastTerritoryStore;
}

describe("LastTerritoryStore fail-closed (onda 343B)", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("aceita território provado e normaliza o nome", async () => {
    const store = await freshStore();
    store.set({ name: "  Pituba   Salvador ", baseUrl: "/ba/salvador/pituba" });
    expect(store.get()).toEqual({
      name: "Pituba Salvador",
      baseUrl: "/ba/salvador/pituba",
    });
    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null")).toEqual({
      name: "Pituba Salvador",
      baseUrl: "/ba/salvador/pituba",
    });

    store.set({ name: "Salvador", baseUrl: "/ba/salvador" });
    expect(store.get()?.baseUrl).toBe("/ba/salvador");
  });

  it("rejeita baseUrl não provada sem sobrescrever o território provado", async () => {
    const store = await freshStore();
    store.set({ name: "Salvador", baseUrl: "/ba/salvador" });
    const listener = vi.fn();
    store.subscribe(listener);

    const invalid = [
      "/xx/cidade-inventada", // UF inexistente
      "/BA/salvador", // UF fora do canônico minúsculo
      "/ba", // sem cidade
      "/ba/salvador/pituba/extra", // além da base territorial
      "/ba/salvador/empresas", // módulo não é território
      "/br/ba/salvador", // forma geográfica, não pública
      "/local/ba/salvador",
      "//evil.example/ba/salvador",
      "https://evil.example/ba/salvador",
      "javascript:alert(1)",
      "/ba/salvador?next=/admin",
      "/ba/salvador#frag",
      "/ba/../salvador",
      "/ba/salvador/",
      "ba/salvador",
      "/ba/Salvador",
      "/ba/salvador ",
      "",
      "   ",
    ];
    for (const baseUrl of invalid) {
      store.set({ name: "Inventado", baseUrl });
      expect(store.get(), baseUrl).toEqual({
        name: "Salvador",
        baseUrl: "/ba/salvador",
      });
    }
    expect(listener).not.toHaveBeenCalled();
    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null")).toEqual({
      name: "Salvador",
      baseUrl: "/ba/salvador",
    });
  });

  it("rejeita nome não provado e entrada malformada", async () => {
    const store = await freshStore();
    const invalid = [
      { name: "", baseUrl: "/ba/salvador" },
      { name: "   ", baseUrl: "/ba/salvador" },
      { name: "undefined", baseUrl: "/ba/salvador" },
      { name: "null", baseUrl: "/ba/salvador" },
      { name: "123", baseUrl: "/ba/salvador" },
      { name: 42, baseUrl: "/ba/salvador" },
      { name: "Salvador", baseUrl: 42 },
      null,
      undefined,
      "/ba/salvador",
    ] as never[];
    for (const entry of invalid) {
      store.set(entry);
      expect(store.get()).toBeNull();
    }
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("hidrata só território provado e remove veneno do storage", async () => {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ name: "Pituba", baseUrl: "/ba/salvador/pituba" }),
    );
    const store = await freshStore();
    expect(store.get()).toEqual({
      name: "Pituba",
      baseUrl: "/ba/salvador/pituba",
    });
  });

  it.each([
    JSON.stringify({ name: "Inventado", baseUrl: "/xx/cidade" }),
    JSON.stringify({ name: "Evil", baseUrl: "//evil.example/ba/salvador" }),
    JSON.stringify({ name: "", baseUrl: "/ba/salvador" }),
    JSON.stringify({ name: 42, baseUrl: "/ba/salvador" }),
    JSON.stringify({ baseUrl: "/ba/salvador" }),
    "null",
    "42",
    "{quebrado",
  ])("storage envenenado não vira território: %s", async (raw) => {
    sessionStorage.setItem(STORAGE_KEY, raw);
    const store = await freshStore();
    expect(store.get()).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("objeto retornado é imutável e mutação da entrada não polui o store", async () => {
    const store = await freshStore();
    const input = { name: "Salvador", baseUrl: "/ba/salvador" };
    store.set(input);
    input.baseUrl = "/xx/cidade";
    expect(store.get()?.baseUrl).toBe("/ba/salvador");
    expect(Object.isFrozen(store.get())).toBe(true);
    // getSnapshot estável para useSyncExternalStore
    expect(store.get()).toBe(store.get());
  });

  it("listener que lança não bloqueia os demais nem a gravação", async () => {
    const store = await freshStore();
    const ok = vi.fn();
    store.subscribe(() => {
      throw new Error("boom");
    });
    store.subscribe(ok);
    expect(() =>
      store.set({ name: "Salvador", baseUrl: "/ba/salvador" }),
    ).not.toThrow();
    expect(ok).toHaveBeenCalledTimes(1);
    expect(store.get()?.baseUrl).toBe("/ba/salvador");
  });
});
