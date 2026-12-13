import { describe, expect, it } from "vitest";
import { validateBody, v } from "../validation.ts";

// validation.ts importa security.ts (módulo Deno): stub mínimo p/ vitest/Node.
(globalThis as unknown as { Deno: unknown }).Deno = {
  env: { get: () => undefined },
};

interface Body {
  email: string;
  role?: string;
}

const schema = {
  email: { required: true, validator: v.email() },
  role: { required: false, validator: v.enum(["user", "admin"] as const) },
};

describe("validateBody strip/rejectUnknown", () => {
  it("remove campos desconhecidos de data (strip padrão)", () => {
    const r = validateBody<Body>(
      { email: "a@b.com", is_admin: true, extra: "x" },
      schema,
    );
    expect(r.ok).toBe(true);
    expect(r.data).toEqual({ email: "a@b.com" });
  });

  it("rejectUnknown transforma campo extra em erro", () => {
    const r = validateBody<Body>(
      { email: "a@b.com", is_admin: true },
      schema,
      { rejectUnknown: true },
    );
    expect(r.ok).toBe(false);
    expect(r.errors.is_admin).toContain("Unknown field");
    expect(r.data).toBeUndefined();
  });

  it("mantém campos do schema, inclusive opcionais presentes", () => {
    const r = validateBody<Body>({ email: "a@b.com", role: "user" }, schema);
    expect(r.ok).toBe(true);
    expect(r.data).toEqual({ email: "a@b.com", role: "user" });
  });

  it("não inclui opcional ausente nem undefined", () => {
    const r = validateBody<Body>({ email: "a@b.com", role: undefined }, schema);
    expect(r.ok).toBe(true);
    expect(r.data).toEqual({ email: "a@b.com" });
    expect(Object.prototype.hasOwnProperty.call(r.data, "role")).toBe(false);
  });

  it("__proto__ injetado não polui nem aparece em data", () => {
    const body = JSON.parse('{"email":"a@b.com","__proto__":{"polluted":true}}');
    const r = validateBody<Body>(body, schema);
    expect(r.ok).toBe(true);
    expect(r.data).toEqual({ email: "a@b.com" });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("erro de campo conhecido continua erro (strip não mascara)", () => {
    const r = validateBody<Body>({ email: "invalido", extra: 1 }, schema);
    expect(r.ok).toBe(false);
    expect(r.errors.email).toBeTruthy();
  });
});
