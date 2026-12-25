import { describe, expect, it } from "vitest";
import {
  getServiceModeById,
  getServiceModeLabel,
  isServiceModeSelected,
  normalizeServiceModeSelection,
  toggleServiceModeSelection,
} from "./serviceModes";

/**
 * Onda 352A (empresas1): residual nomeado em 333A/334A/348A.
 * `modos_atendimento` gravado com a grafia acentuada do rotulo
 * ("Atendimento a Domicílio") nao casava no SSOT: o modo provado sumia
 * das superficies publicas (card/detalhe filtram pelo catalogo) e, no
 * editor, id + variante acentuada duplicavam a selecao.
 */
describe("serviceModes: variante acentuada do modo gravado (onda352a)", () => {
  it("rotulo/id com acento, caixa e espacos extras canonizam", () => {
    expect(getServiceModeById("Atendimento a Domicílio")?.id).toBe("domicilio");
    expect(getServiceModeById("domicílio")?.id).toBe("domicilio");
    expect(getServiceModeById("  DOMICÍLIO  ")?.id).toBe("domicilio");
    expect(getServiceModeById("Atendimento   a  Domicílio")?.id).toBe(
      "domicilio",
    );
    // Grafia antiga sem acento (rotulo gravado) segue provada.
    expect(getServiceModeById("Atendimento a Domicilio")?.id).toBe("domicilio");
    expect(getServiceModeLabel("Atendimento a Domicílio")).toBe(
      "Atendimento a Domicílio",
    );
  });

  it("separador do id nao esconde modo provado", () => {
    expect(getServiceModeById("consumo local")?.id).toBe("consumo_local");
    expect(getServiceModeById("consumo-local")?.id).toBe("consumo_local");
    expect(getServiceModeById("consumo_local")?.id).toBe("consumo_local");
  });

  it("selecao deduplica id x variante e o toggle remove a variante", () => {
    expect(
      normalizeServiceModeSelection([
        "Atendimento a Domicílio",
        "domicilio",
        "consumo local",
        "consumo_local",
      ]),
    ).toEqual(["domicilio", "consumo_local"]);
    expect(isServiceModeSelected(["domicílio"], "domicilio")).toBe(true);
    expect(toggleServiceModeSelection(["domicílio"], "domicilio")).toEqual([]);
    // Texto declarado fora do catalogo: preservado, sem duplicar por acento.
    expect(normalizeServiceModeSelection(["Balcão", "balcao"])).toEqual([
      "Balcão",
    ]);
  });

  it("quase-modo nao vira fato provado; declarado e vazio intactos", () => {
    expect(getServiceModeById("atendimento domiciliar")).toBeUndefined();
    expect(getServiceModeById("domicilioo")).toBeUndefined();
    expect(getServiceModeById("consumo")).toBeUndefined();
    expect(getServiceModeById("delivery express")).toBeUndefined();
    expect(getServiceModeLabel("  Balcão  ")).toBe("Balcão");
    expect(getServiceModeLabel("")).toBe("");
    expect(getServiceModeLabel("   ")).toBe("");
  });

  it("regressao: ids e rotulos ja canonizados seguem iguais", () => {
    expect(getServiceModeLabel("delivery")).toBe("Delivery");
    expect(getServiceModeLabel(" DELIVERY ")).toBe("Delivery");
    expect(getServiceModeLabel("atendimento presencial")).toBe(
      "Atendimento Presencial",
    );
    expect(getServiceModeLabel("Consumo no Local")).toBe("Consumo no Local");
    expect(getServiceModeById("Retirada")?.id).toBe("retirada");
  });
});
