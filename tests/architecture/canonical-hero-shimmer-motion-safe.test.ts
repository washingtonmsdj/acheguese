import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const hero = fs.readFileSync(
  path.join(ROOT, "src/shared/components/hero/CanonicalHero.tsx"),
  "utf8",
);

describe("CanonicalHero shimmer motion-safe", () => {
  it("runs the infinite title shimmer only without reduced-motion preference", () => {
    expect(hero).toContain(
      "motion-safe:animate-[shimmer_3s_ease-in-out_infinite]",
    );
    // Nenhuma animação infinita arbitrária sem o prefixo motion-safe:
    // o componente não pode depender do CSS global de acessibilidade
    // (accessibility-core.css) carregar para neutralizar o shimmer.
    const bareInfiniteAnimations =
      hero.match(/(?<!motion-safe:)animate-\[[^\]]*infinite[^\]]*\]/g) ?? [];
    expect(bareInfiniteAnimations).toEqual([]);
  });

  it("keeps the static gradient legible when the shimmer does not run", () => {
    // Sem animação, o highlight continua sendo texto com gradiente
    // recortado — nunca texto transparente sem fundo.
    expect(hero).toContain("bg-gradient-to-r from-primary via-accent to-primary");
    expect(hero).toContain("bg-clip-text text-transparent");
    expect(hero).toContain("bg-[length:200%_auto]");
  });

  it("disables quick-filter chip transitions under reduced motion", () => {
    expect(hero).toContain("transition-all motion-reduce:transition-none");
  });
});
