/**
 * Onda 290B — upload de fotos do anúncio: erro ≠ vazio.
 *
 * uploadMultipleImages retornava [] em qualquer falha (sem login,
 * arquivo inválido, erro de storage) e o NovoClassificadoPage criava
 * o anúncio sem as fotos exibindo "Anúncio publicado com sucesso!".
 * Agora falha lança, e a página aborta se o upload vier parcial.
 * deleteImage (só estado local + toast de sucesso, sem apagar o
 * asset e sem chamador) foi removido.
 */
import { readFileSync } from "node:fs";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  activeProfile: { id: "profile-1" } as { id: string } | null,
  validateImage: vi.fn(),
  uploadClassifiedImage: vi.fn(),
  uploadMultipleImages: vi.fn(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: mocks.activeProfile }),
}));
vi.mock("@/core/classifieds/services/ClassifiedImageService", () => ({
  ClassifiedImageService: {
    validateImage: mocks.validateImage,
    uploadClassifiedImage: mocks.uploadClassifiedImage,
    uploadMultipleImages: mocks.uploadMultipleImages,
  },
}));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

import { useClassifiedImageUpload } from "./useClassifiedImageUpload";

const file = () => new File(["x"], "foto.jpg", { type: "image/jpeg" });
const uploaded = {
  reference: "ref-1",
  url: "https://example.invalid/foto.jpg",
  fileName: "foto.jpg",
  size: 1,
  width: 10,
  height: 10,
};

describe("useClassifiedImageUpload — erro de upload lança (290B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.activeProfile = { id: "profile-1" };
    mocks.validateImage.mockReturnValue({ valid: true });
    mocks.uploadMultipleImages.mockResolvedValue([uploaded]);
    mocks.uploadClassifiedImage.mockResolvedValue(uploaded);
  });

  it("sucesso devolve as imagens enviadas", async () => {
    const { result } = renderHook(() => useClassifiedImageUpload());
    await act(async () => {
      await expect(
        result.current.uploadMultipleImages([file()]),
      ).resolves.toEqual([uploaded]);
    });
    expect(result.current.error).toBeNull();
  });

  it("falha de storage lança em vez de [] (anúncio sem foto)", async () => {
    mocks.uploadMultipleImages.mockRejectedValue(new Error("storage down"));
    const { result } = renderHook(() => useClassifiedImageUpload());
    await act(async () => {
      await expect(
        result.current.uploadMultipleImages([file()]),
      ).rejects.toThrow();
    });
    expect(result.current.error).not.toBeNull();
    expect(result.current.uploadedImages).toEqual([]);
  });

  it("arquivo inválido lança e não chama o storage", async () => {
    mocks.validateImage.mockReturnValue({
      valid: false,
      error: "Tipo nao suportado.",
    });
    const { result } = renderHook(() => useClassifiedImageUpload());
    await act(async () => {
      await expect(
        result.current.uploadMultipleImages([file()]),
      ).rejects.toThrow(/inválido/);
    });
    expect(mocks.uploadMultipleImages).not.toHaveBeenCalled();
  });

  it("sem login lança em vez de []", async () => {
    mocks.activeProfile = null;
    const { result } = renderHook(() => useClassifiedImageUpload());
    await act(async () => {
      await expect(
        result.current.uploadMultipleImages([file()]),
      ).rejects.toThrow(/logado/);
    });
    expect(mocks.uploadMultipleImages).not.toHaveBeenCalled();
  });

  it("uploadImage individual também lança em vez de null", async () => {
    mocks.uploadClassifiedImage.mockRejectedValue(new Error("storage down"));
    const { result } = renderHook(() => useClassifiedImageUpload());
    await act(async () => {
      await expect(result.current.uploadImage(file())).rejects.toThrow();
    });
  });

  it("sem deleteImage de sucesso falso; página aborta upload parcial", () => {
    const { result } = renderHook(() => useClassifiedImageUpload());
    expect(result.current).not.toHaveProperty("deleteImage");
    const page = readFileSync(
      "src/modules/classifieds/pages/NovoClassificadoPage.tsx",
      "utf8",
    );
    expect(page).toContain("uploadedImages.length !== photos.length");
    expect(page).toContain("Nem todas as fotos foram enviadas");
  });
});
