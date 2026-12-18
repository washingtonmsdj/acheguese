import { act, renderHook } from "@testing-library/react";
import type { ChangeEvent } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useCreatePostForm } from "./useCreatePostForm";

const toastError = vi.hoisted(() => vi.fn());

vi.mock("sonner", () => ({
  toast: { error: toastError, success: vi.fn(), info: vi.fn() },
}));

function imageFile(name: string, type: string, size = 1024): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function selectEvent(files: File[]) {
  return {
    target: { files, value: "C:\\fakepath\\foto" },
  } as unknown as ChangeEvent<HTMLInputElement> & {
    target: { files: File[]; value: string };
  };
}

describe("useCreatePostForm — seleção de imagens honesta (onda 313B)", () => {
  beforeEach(() => {
    toastError.mockClear();
    let counter = 0;
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => `blob:preview-${++counter}`),
      revokeObjectURL: vi.fn(),
    });
  });

  it("rejeita formato fora da allowlist de mídia na seleção, sem preview fantasma", () => {
    const { result } = renderHook(() => useCreatePostForm());
    const event = selectEvent([
      imageFile("vetor.svg", "image/svg+xml"),
      imageFile("foto.heic", "image/heic"),
      imageFile("foto.png", "image/png"),
    ]);

    act(() => result.current.handleFileSelect(event));

    expect(result.current.imageFiles.map((file) => file.name)).toEqual([
      "foto.png",
    ]);
    expect(result.current.images).toHaveLength(1);
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(String(toastError.mock.calls[0][0])).toMatch(/formato/i);
    expect(event.target.value).toBe("");
  });

  it("rejeita imagem acima do teto do preset post_image na seleção", () => {
    const { result } = renderHook(() => useCreatePostForm());
    const event = selectEvent([
      imageFile("grande.jpg", "image/jpeg", 5 * 1024 * 1024 + 1),
    ]);

    act(() => result.current.handleFileSelect(event));

    expect(result.current.imageFiles).toEqual([]);
    expect(result.current.images).toEqual([]);
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(String(toastError.mock.calls[0][0])).toMatch(/5\s?MB|tamanho/i);
    // Input limpo mesmo sem nenhum aceito: selecionar o mesmo arquivo de
    // novo precisa disparar change outra vez.
    expect(event.target.value).toBe("");
  });

  it("avisa quando a seleção passa do limite de imagens em vez de descartar em silêncio", () => {
    const { result } = renderHook(() => useCreatePostForm());
    const event = selectEvent([
      imageFile("1.png", "image/png"),
      imageFile("2.png", "image/png"),
      imageFile("3.png", "image/png"),
      imageFile("4.png", "image/png"),
      imageFile("5.png", "image/png"),
    ]);

    act(() => result.current.handleFileSelect(event));

    expect(result.current.imageFiles).toHaveLength(4);
    expect(result.current.images).toHaveLength(4);
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(String(toastError.mock.calls[0][0])).toMatch(/4 imagens|limite/i);
    expect(event.target.value).toBe("");
  });

  it("seleção válida entra sem erro", () => {
    const { result } = renderHook(() => useCreatePostForm());
    const event = selectEvent([
      imageFile("a.webp", "image/webp"),
      imageFile("b.gif", "image/gif"),
    ]);

    act(() => result.current.handleFileSelect(event));

    expect(result.current.imageFiles).toHaveLength(2);
    expect(result.current.images).toHaveLength(2);
    expect(toastError).not.toHaveBeenCalled();
    expect(event.target.value).toBe("");
  });
});
