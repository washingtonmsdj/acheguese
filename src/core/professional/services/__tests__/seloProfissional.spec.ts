import { describe, expect, it } from "vitest";
import { mapProfessionalRow } from "../professional.mappers";

type Row = Parameters<typeof mapProfessionalRow>[0];
const row = (is_verified: boolean | null) =>
  ({ id: "p1", is_verified, profiles: { name: "Ana", verified: true } }) as unknown as Row;

describe("selo de profissional verificado", () => {
  it("não herda a verificação da pessoa quando o cadastro não foi verificado", () => {
    expect(mapProfessionalRow(row(null)).is_verified).toBe(false);
    expect(mapProfessionalRow(row(false)).is_verified).toBe(false);
  });

  it("aparece quando o cadastro profissional foi verificado", () => {
    expect(mapProfessionalRow(row(true)).is_verified).toBe(true);
  });
});
