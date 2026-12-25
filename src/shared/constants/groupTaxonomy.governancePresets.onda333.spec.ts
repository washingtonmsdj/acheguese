import { describe, expect, it } from "vitest";
import { GROUP_GOVERNANCE_PRESETS } from "./groupTaxonomy";

/**
 * Onda 333B — Comunidade-2: preset de governança fantasma.
 *
 * O diálogo de criar grupo resolve o preset ativo com
 * `GROUP_GOVERNANCE_PRESETS.find(join/posting iguais)`. Se dois presets
 * declaram o mesmo par de políticas, o segundo nunca aparece
 * selecionado e clicar nele grava exatamente o mesmo grupo que o
 * primeiro — promessa ("moderação ativa") sem efeito algum.
 */
describe("GROUP_GOVERNANCE_PRESETS (onda 333B)", () => {
  it("cada preset declara um par de políticas único", () => {
    const pairs = GROUP_GOVERNANCE_PRESETS.map(
      (preset) => `${preset.joinPolicy}/${preset.postingPolicy}`,
    );
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it("todo preset ofertado é o ativo quando suas políticas estão vigentes", () => {
    for (const preset of GROUP_GOVERNANCE_PRESETS) {
      const active = GROUP_GOVERNANCE_PRESETS.find(
        (candidate) =>
          candidate.joinPolicy === preset.joinPolicy &&
          candidate.postingPolicy === preset.postingPolicy,
      );
      expect(active?.id).toBe(preset.id);
    }
  });

  it("não oferta preset sem política própria que o distinga", () => {
    expect(
      GROUP_GOVERNANCE_PRESETS.map((preset) => preset.id),
    ).not.toContain("moderated");
  });
});
