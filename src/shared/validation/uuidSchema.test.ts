import { describe, expect, it } from "vitest";
import { z } from "zod/v3";
import { uuidSchema } from "./uuidSchema";

const NIL = "00000000-0000-0000-0000-000000000000";
const MAX = "ffffffff-ffff-ffff-ffff-ffffffffffff";

describe("uuidSchema canônico", () => {
  it("rejeita nil e max que o .uuid() do zod/v3 aceitava", () => {
    // Prova da divergência que motivou o schema: o formato nativo
    // aceita as sentinelas reservadas como se fossem IDs.
    expect(z.string().uuid().safeParse(NIL).success).toBe(true);
    expect(z.string().uuid().safeParse(MAX).success).toBe(true);
    expect(uuidSchema().safeParse(NIL).success).toBe(false);
    expect(uuidSchema().safeParse(MAX).success).toBe(false);
    expect(uuidSchema().safeParse(MAX.toUpperCase()).success).toBe(false);
  });

  it("aceita qualquer versão/variante, incluindo ID semeado fora de v1-v5", () => {
    for (const id of [
      "550e8400-e29b-41d4-a716-446655440000",
      "550e8400-e29b-71d4-a716-446655440000",
      "a0000000-0000-0000-0000-000000000001",
      "550E8400-E29B-41D4-A716-446655440000",
    ]) {
      expect(uuidSchema().safeParse(id).success, id).toBe(true);
    }
  });

  it("rejeita formato fora do canônico e não-string", () => {
    for (const bad of [
      "",
      "550e8400e29b41d4a716446655440000",
      "{550e8400-e29b-41d4-a716-446655440000}",
      "550e8400-e29b-41d4-a716-44665544000g",
      42,
      null,
      undefined,
    ]) {
      expect(uuidSchema().safeParse(bad).success).toBe(false);
    }
  });

  it("preserva mensagem customizada e required_error", () => {
    const schema = uuidSchema("Territorio invalido", "Campo obrigatório");
    const nilResult = schema.safeParse(NIL);
    expect(nilResult.success).toBe(false);
    if (!nilResult.success) {
      expect(nilResult.error.issues[0]?.message).toBe("Territorio invalido");
    }
    const missingResult = schema.safeParse(undefined);
    expect(missingResult.success).toBe(false);
    if (!missingResult.success) {
      expect(missingResult.error.issues[0]?.message).toBe("Campo obrigatório");
    }
  });

  it("compõe com optional/nullable sem aceitar nil quando presente", () => {
    const optional = uuidSchema().optional();
    expect(optional.safeParse(undefined).success).toBe(true);
    expect(optional.safeParse(NIL).success).toBe(false);
    const nullable = uuidSchema().nullable();
    expect(nullable.safeParse(null).success).toBe(true);
    expect(nullable.safeParse(NIL).success).toBe(false);
  });
});
