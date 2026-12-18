import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ImageGallery } from "./ImageGallery";

vi.mock("./imageDownload", () => ({
  fetchImageDownload: vi.fn(),
}));

vi.mock("@/core/media", () => ({
  resolveMediaAssetSources: (images: string[]) => images,
}));

vi.mock("@/shared/components/security/SafeImage", () => ({
  SafeImage: ({ alt }: { alt?: string }) => <img alt={alt} />,
}));

const postA = [
  "https://example.com/a1.jpg",
  "https://example.com/a2.jpg",
  "https://example.com/a3.jpg",
  "https://example.com/a4.jpg",
];
const postB = ["https://example.com/b1.jpg"];

describe("ImageGallery — lightbox amarrado ao conjunto de imagens do post", () => {
  it("trocar de post fecha o lightbox (sem contador fantasma 4 / 1)", async () => {
    const { rerender } = render(<ImageGallery images={postA} />);
    fireEvent.click(screen.getByAltText("Imagem 4"));
    expect(await screen.findByText("4 / 4")).toBeTruthy();

    rerender(<ImageGallery images={postB} />);

    expect(screen.queryByText("4 / 1")).toBeNull();
    expect(screen.queryByText(/\/ 1$/)).toBeNull();
    expect(screen.getByAltText("Imagem 1")).toBeTruthy();
  });

  it("mesmas imagens (nova referência de array) mantêm o lightbox aberto", async () => {
    const { rerender } = render(<ImageGallery images={postA} />);
    fireEvent.click(screen.getByAltText("Imagem 2"));
    expect(await screen.findByText("2 / 4")).toBeTruthy();

    rerender(<ImageGallery images={[...postA]} />);

    expect(screen.getByText("2 / 4")).toBeTruthy();
  });

  it("imagens somem e voltam de outro post: lightbox não ressuscita", async () => {
    const { rerender } = render(<ImageGallery images={postA} />);
    fireEvent.click(screen.getByAltText("Imagem 3"));
    expect(await screen.findByText("3 / 4")).toBeTruthy();

    rerender(<ImageGallery images={[]} />);
    rerender(<ImageGallery images={postB} />);

    expect(screen.queryByText(/\/ 1$/)).toBeNull();
    expect(screen.getByAltText("Imagem 1")).toBeTruthy();
  });
});
