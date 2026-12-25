import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  consumePendingNewPost,
  emitNewPost,
  subscribeNewPost,
} from "./newPostHighlight";

const STORAGE_KEY = "community:highlight-post-id";

describe("newPostHighlight (onda336)", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    window.sessionStorage.clear();
  });

  it("entrega em memória não deixa pendência para remontar o feed", () => {
    const received: string[] = [];
    const unsubscribe = subscribeNewPost((id) => received.push(id));

    emitNewPost("post-1");
    unsubscribe();

    expect(received).toEqual(["post-1"]);
    // Remontar o CommunityFeed não pode destacar/rolar de novo.
    expect(consumePendingNewPost()).toBeNull();
  });

  it("sem ouvinte, pendência fresca é consumida uma única vez", () => {
    emitNewPost("post-2");
    vi.advanceTimersByTime(60_000);

    expect(consumePendingNewPost()).toBe("post-2");
    expect(consumePendingNewPost()).toBeNull();
  });

  it("pendência velha não sequestra a rolagem ao voltar ao feed", () => {
    emitNewPost("post-3");
    vi.advanceTimersByTime(10 * 60_000);

    expect(consumePendingNewPost()).toBeNull();
    expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("valor legado/corrompido no storage é descartado, nunca destacado", () => {
    window.sessionStorage.setItem(STORAGE_KEY, "post-antigo-sem-carimbo");
    expect(consumePendingNewPost()).toBeNull();
    expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
