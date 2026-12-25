import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function read(relative: string): string {
  return fs.readFileSync(path.join(ROOT, relative), "utf8");
}

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

// Inventário classificado de role="img" em src/. Cada sítio é imagem
// informativa sem texto equivalente ao lado, ou primitivo cujo nome
// vem do chamador. Sítio novo reprova até ser classificado aqui:
// role="img" torna os filhos presentacionais, então nunca pode
// envolver controle focável nem duplicar texto adjacente.
const CLASSIFIED_ROLE_IMG: Record<string, number> = {
  // Selo "Empresa verificada": informação só no ícone, ao lado do nome.
  "src/app/features/business-landing/pages/TerritoryBusinessDirectory.tsx": 1,
  "src/modules/business/company/pages/TerritoryBusinessDetail.tsx": 1,
  "src/core/business/pages/CategoryBusinessPage.tsx": 1,
  // Selo "Empresa verificada" na lista de empresas da Central.
  "src/core/profiles/components/hub/BusinessModulesSection.tsx": 1,
  // Selo "Morador verificado": informação só no ícone.
  "src/core/community-feed/components/UnifiedPostCard/PostHeader.tsx": 1,
  // Contorno territorial; decorative remove role e nome juntos.
  "src/core/maps/components/NeighborhoodTerritoryArt.tsx": 1,
  // Emoji de tipo (profissional/empresa) com nome, não o nome do emoji.
  "src/shared/components/recomendacoes/AnswerCard.tsx": 2,
  "src/shared/components/recomendacoes/AnswerForm.tsx": 1,
  // Placeholder primitivo: nome é o alt do chamador; alt="" é decorativo.
  "src/shared/components/security/SafeImage.tsx": 1,
  // Iniciais primitivo: nome é alt/“Logo de …”; alt="" é decorativo.
  "src/shared/components/ui/business-logo.tsx": 1,
};

describe("role img accessibility", () => {
  it("freezes the classified inventory of role img sites", () => {
    const found: Record<string, number> = {};
    for (const file of walk(path.join(ROOT, "src"))) {
      const matches = fs
        .readFileSync(file, "utf8")
        .match(/role=(?:"img"|\{[^}]*"img")/g);
      if (matches) {
        found[path.relative(ROOT, file).split(path.sep).join("/")] = matches.length;
      }
    }
    expect(found).toEqual(CLASSIFIED_ROLE_IMG);
  });

  it("never puts focusable map controls inside role img", () => {
    // O runtime passivo injeta atribuição (link) e zoom (botões)
    // dentro do container: group preserva os controles, img os
    // esconderia do leitor de tela mantendo o foco de teclado.
    const passive = read("src/core/maps/components/v3/MapLibrePassiveRuntime.tsx");
    expect(passive).toContain('role="group"');
    expect(passive).not.toContain('role="img"');
    expect(passive).toContain('aria-label="Mapa territorial"');
  });

  it("keeps the preparation pot decorative like its sibling status icons", () => {
    // O título ao lado ("Seu pedido está em preparo") já anuncia o
    // estado; os demais StatusIcon são aria-hidden.
    const surface = read(
      "src/modules/business/gastronomy/pages/OrderTrackingSurface.tsx",
    );
    expect(surface).not.toContain('aria-label="Pedido sendo preparado"');
    expect(surface).toContain("Decorativo como os demais StatusIcon");
  });

  it("treats empty alt as decorative in image primitives", () => {
    const safeImage = read("src/shared/components/security/SafeImage.tsx");
    expect(safeImage).toContain('const decorative = alt.trim() === "";');
    expect(safeImage).toContain('role={decorative ? undefined : "img"}');
    expect(safeImage).toContain("aria-hidden={decorative || undefined}");

    const businessLogo = read("src/shared/components/ui/business-logo.tsx");
    // alt="" explícito não pode virar "Logo de …" pelo fallback com ||.
    expect(businessLogo).toContain("const ariaLabel = alt ?? `Logo de ${name}`;");
    expect(businessLogo).toContain('role={decorative ? undefined : "img"}');
    expect(businessLogo).toContain("aria-hidden={decorative || undefined}");
  });

  it("keeps informative sites named", () => {
    expect(
      read("src/core/community-feed/components/UnifiedPostCard/PostHeader.tsx"),
    ).toContain('aria-label="Morador verificado"');
    const answerCard = read("src/shared/components/recomendacoes/AnswerCard.tsx");
    expect(answerCard).toContain('aria-label="Profissional"');
    expect(answerCard).toContain('aria-label="Empresa"');
    const art = read("src/core/maps/components/NeighborhoodTerritoryArt.tsx");
    expect(art).toContain('role={decorative ? undefined : "img"}');
    expect(art).toContain("aria-hidden={decorative || undefined}");
  });
});
