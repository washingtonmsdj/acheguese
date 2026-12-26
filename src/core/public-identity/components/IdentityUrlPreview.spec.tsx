import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { IdentityUrlPreview } from "./IdentityUrlPreview";

describe("IdentityUrlPreview", () => {
  it.each([
    ["https://acheguese.com.br/:uf/:cidade/:territorio/empresas/padaria", "acheguese.com.br/…/empresas/padaria"],
    ["https://acheguese.com.br/ba/salvador/santa-cruz/empresas/padaria", "acheguese.com.br/ba/salvador/santa-cruz/empresas/padaria"],
    ["https://acheguese.com.br/@maria", "acheguese.com.br/@maria"],
  ])("mostra %s sem as partes ainda não escolhidas", (url, shown) => {
    render(<IdentityUrlPreview url={url} />);
    expect(screen.getByText(shown)).toBeInTheDocument();
  });
});
