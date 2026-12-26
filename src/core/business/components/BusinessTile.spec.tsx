import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BusinessTile } from "./BusinessTile";

const PATH =
  "2f98b429-1ac6-4849-9d5d-f6ee7faa98e6/business_logo/v1/5f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d.jpg";

describe("BusinessTile", () => {
  it("transforma a referência guardada no endereço público da logo", () => {
    const { container } = render(
      <BusinessTile category="outros" logoUrl={`storage://media-assets/${PATH}`} />,
    );
    const src = container.querySelector("img")?.getAttribute("src");
    expect(src).toMatch(/^https?:\/\//);
    expect(src).toContain(`/storage/v1/object/public/media-assets/${PATH}`);
  });

  it.each([null, "", "https://outro-site.example/logo.png"])(
    "sem logo própria (%s) entra o ícone da categoria",
    (logoUrl) => {
      const { container } = render(<BusinessTile category="outros" logoUrl={logoUrl} />);
      expect(container.querySelector("img")).toBeNull();
      expect(container.querySelector("svg")).not.toBeNull();
    },
  );
});
