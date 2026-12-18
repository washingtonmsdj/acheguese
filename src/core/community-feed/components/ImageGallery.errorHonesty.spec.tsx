import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ImageGallery } from "./ImageGallery";

const { fetchImageDownloadMock, toastErrorMock } = vi.hoisted(() => ({
  fetchImageDownloadMock: vi.fn(),
  toastErrorMock: vi.fn(),
}));

vi.mock("./imageDownload", () => ({
  fetchImageDownload: fetchImageDownloadMock,
}));

vi.mock("sonner", () => ({
  toast: { error: toastErrorMock },
}));

vi.mock("@/core/media", () => ({
  resolveMediaAssetSources: (images: string[]) => images,
}));

vi.mock("@/shared/components/security/SafeImage", () => ({
  SafeImage: ({ alt }: { alt?: string }) => <img alt={alt} />,
}));

async function openLightboxAndDownload() {
  render(<ImageGallery images={["https://example.com/foto.jpg"]} />);
  fireEvent.click(screen.getByAltText("Imagem 1"));
  fireEvent.click(
    await screen.findByRole("button", { name: /baixar imagem/i }),
  );
}

describe("ImageGallery — download sem falha silenciosa", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("avisa quando o download é recusado pela validação (null)", async () => {
    fetchImageDownloadMock.mockResolvedValue(null);

    await openLightboxAndDownload();

    await waitFor(() =>
      expect(toastErrorMock).toHaveBeenCalledWith(
        "Não foi possível baixar a imagem. Tente novamente.",
      ),
    );
  });

  it("avisa quando o download lança erro (rede/timeout)", async () => {
    fetchImageDownloadMock.mockRejectedValue(new Error("network down"));

    await openLightboxAndDownload();

    await waitFor(() =>
      expect(toastErrorMock).toHaveBeenCalledWith(
        "Não foi possível baixar a imagem. Tente novamente.",
      ),
    );
  });

  it("não avisa erro quando o download dá certo", async () => {
    fetchImageDownloadMock.mockResolvedValue({
      blob: new Blob(["x"], { type: "image/jpeg" }),
      extension: "jpg",
    });
    const createObjectURL = vi.fn(() => "blob:foto");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(window.URL, "createObjectURL", {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(window.URL, "revokeObjectURL", {
      configurable: true,
      value: revokeObjectURL,
    });
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    await openLightboxAndDownload();

    await waitFor(() => expect(anchorClick).toHaveBeenCalledTimes(1));
    expect(toastErrorMock).not.toHaveBeenCalled();
    anchorClick.mockRestore();
  });
});
