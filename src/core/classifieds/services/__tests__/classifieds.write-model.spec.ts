import { describe, expect, it } from "vitest";
import { parsePersistedReportStatus } from "@/core/moderation/reportReasons";
import {
  toClassifiedInsert,
  toClassifiedUpdate,
} from "../classifieds.write-model";
import type { CreateClassifiedInput } from "../types";

const base: CreateClassifiedInput = {
  title: "Bike",
  description: "Usada",
  price: 100,
  category: "esporte",
  condition: "used",
  photos: [],
  location_id: "loc-1",
};

describe("classifieds write-model price", () => {
  it("preserva preco valido, zero e null (doacao)", () => {
    expect(toClassifiedInsert("u1", base, "bike").price).toBe(100);
    expect(toClassifiedInsert("u1", { ...base, price: 0 }, "bike").price).toBe(0);
    expect(
      toClassifiedInsert("u1", { ...base, price: null }, "bike").price,
    ).toBeNull();
    expect(toClassifiedUpdate({ price: null }).price).toBeNull();
  });

  it("recusa preco negativo/NaN/Infinity na criacao e na edicao", () => {
    for (const price of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => toClassifiedInsert("u1", { ...base, price }, "bike")).toThrow(
        "Preco do classificado e invalido.",
      );
      expect(() => toClassifiedUpdate({ price })).toThrow(
        "Preco do classificado e invalido.",
      );
    }
  });
});

describe("parsePersistedReportStatus", () => {
  const allowed = ["pending", "reviewed", "resolved", "dismissed"] as const;

  it("preserva status valido do enum", () => {
    expect(parsePersistedReportStatus("pending", allowed)).toBe("pending");
    expect(parsePersistedReportStatus("dismissed", allowed)).toBe("dismissed");
  });

  it("recusa status desconhecido/legado em vez de cast cru", () => {
    for (const status of ["under_review", "investigating", "", "PENDING"]) {
      expect(() => parsePersistedReportStatus(status, allowed)).toThrow(
        "Status de denuncia persistido e invalido.",
      );
    }
  });
});
