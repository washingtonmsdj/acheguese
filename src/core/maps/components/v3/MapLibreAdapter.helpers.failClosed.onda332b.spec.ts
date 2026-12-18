import { describe, expect, it } from "vitest";
import {
  createClusterRenderMarker,
  createUserLocationMarker,
  getRecordBoolean,
  MARKER_TYPE_TO_LAYER,
  setRecordBoolean,
} from "./MapLibreAdapter.helpers";

const asRecord = (v: unknown) => v as Record<string, boolean>;

describe("onda332b MapLibreAdapter.helpers fail-closed", () => {
  it("camada presente mas malformada nunca afirma visível; ausente é undefined", () => {
    expect(getRecordBoolean({ businesses: true }, "businesses")).toBe(true);
    expect(getRecordBoolean({ businesses: false }, "businesses")).toBe(false);
    expect(getRecordBoolean({}, "businesses")).toBeUndefined();
    // "false"/0/null presentes = malformado => false (não cai no default visível)
    expect(getRecordBoolean(asRecord({ businesses: "false" }), "businesses")).toBe(false);
    expect(getRecordBoolean(asRecord({ businesses: 0 }), "businesses")).toBe(false);
    expect(getRecordBoolean(asRecord({ businesses: null }), "businesses")).toBe(false);
    expect(getRecordBoolean(asRecord(null), "businesses")).toBeUndefined();
    expect(getRecordBoolean(asRecord([true]), "businesses")).toBeUndefined();
    expect(getRecordBoolean({ businesses: true }, "  ")).toBeUndefined();
    expect(getRecordBoolean({ businesses: true }, "constructor")).toBeUndefined();
  });

  it("setRecordBoolean não grava coerção nem chave fantasma e saneia a origem", () => {
    expect(setRecordBoolean({ a: true }, "b", false)).toEqual({ a: true, b: false });
    expect(setRecordBoolean(asRecord({ a: "false", b: true }), "c", true)).toEqual({
      b: true,
      c: true,
    });
    expect(setRecordBoolean({ a: true }, "b", "false" as unknown as boolean)).toEqual({
      a: true,
      b: false,
    });
    expect(setRecordBoolean({ a: true }, "  ", true)).toEqual({ a: true });
    expect(setRecordBoolean(asRecord(null), "a", true)).toEqual({ a: true });
    const proto = setRecordBoolean({}, "__proto__", true);
    expect(Object.getPrototypeOf(proto)).toBe(Object.prototype);
    expect(getRecordBoolean(proto, "__proto__")).toBe(true);
  });

  it("tipo de marcador desconhecido/protótipo não vira camada", () => {
    expect(MARKER_TYPE_TO_LAYER.business).toBe("businesses");
    expect(MARKER_TYPE_TO_LAYER["constructor"]).toBeUndefined();
    expect(MARKER_TYPE_TO_LAYER["__proto__"]).toBeUndefined();
    expect(MARKER_TYPE_TO_LAYER["toString"]).toBeUndefined();
  });

  it("marcador do usuário só com coordenada provada", () => {
    const ok = createUserLocationMarker({ latitude: -12.97, longitude: -38.5 });
    expect(ok?.title).toBe("Você está aqui");
    expect(ok?.coordinates).toEqual({ latitude: -12.97, longitude: -38.5 });
    expect(createUserLocationMarker({ latitude: -12.97, longitude: -38.5 }, "  Casa " )?.title).toBe("Casa");
    expect(createUserLocationMarker({ latitude: -12.97, longitude: -38.5 }, "   ")?.title).toBe("Você está aqui");
    for (const bad of [
      { latitude: 999, longitude: -38.5 },
      { latitude: -12.97, longitude: 999 },
      { latitude: Number.NaN, longitude: -38.5 },
      { latitude: 0, longitude: 0 },
      { latitude: "-12.97", longitude: -38.5 },
      null,
      undefined,
    ]) {
      expect(createUserLocationMarker(bad as never)).toBeNull();
    }
  });

  it("cluster só com id/contagem/coordenada provados", () => {
    const ok = createClusterRenderMarker(7, 12, [-38.5, -12.97]);
    expect(ok?.id).toBe("cluster-7");
    expect(ok?.title).toBe("12 itens");
    expect(ok?.coordinates).toEqual({ latitude: -12.97, longitude: -38.5 });
    for (const args of [
      [Number.NaN, 12, [-38.5, -12.97]],
      [-1, 12, [-38.5, -12.97]],
      [1.5, 12, [-38.5, -12.97]],
      [7, 0, [-38.5, -12.97]],
      [7, 1, [-38.5, -12.97]],
      [7, 2.5, [-38.5, -12.97]],
      [7, Number.NaN, [-38.5, -12.97]],
      [7, 12, [-38.5, 999]],
      [7, 12, [0, 0]],
      [7, 12, ["-38.5", -12.97]],
      [7, 12, null],
      [7, 12, [-38.5]],
    ] as const) {
      expect(createClusterRenderMarker(args[0] as never, args[1] as never, args[2] as never)).toBeNull();
    }
  });
});
