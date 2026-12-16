import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(
  resolve(process.cwd(), "src/app/pages/EmpresaDetailLandingPage.tsx"),
  "utf8",
);
const detail = readFileSync(
  resolve(
    process.cwd(),
    "src/modules/business/company/pages/TerritoryBusinessDetail.tsx",
  ),
  "utf8",
);

describe("business public action truthfulness", () => {
  it("does not claim a copied phone without a copy action", () => {
    // A superficie ativa nao copia telefone: o detalhe expoe link tel:
    // validado (buildTelUrl). Sem acao de copiar, nenhum sucesso de copia
    // pode ser anunciado; se a acao voltar, o sucesso so pode vir depois
    // do await do clipboard, como no share abaixo.
    expect(detail).toContain("const phoneHref = buildTelUrl(phone);");
    expect(page).not.toContain("handleCopyPhone");
    expect(page).not.toMatch(/toast\.success\("Telefone copiado!"\)/);
    expect(detail).not.toMatch(/toast\.success\("Telefone copiado!"\)/);
    expect(detail).not.toContain("navigator.clipboard.writeText(phone)");
  });

  it("does not turn native-share cancellation into a clipboard action", () => {
    expect(page).toContain('error.name === "AbortError"');
    expect(page).toContain("await navigator.clipboard.writeText(window.location.href)");
    expect(page).toContain('toast.error("Não foi possível compartilhar esta empresa.")');
    expect(page).not.toContain("user cancel and unsupported paths should fall back below");
  });
});
