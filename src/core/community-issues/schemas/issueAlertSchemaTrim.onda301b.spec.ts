import { describe, expect, it } from "vitest";
import { createIssueSchema, updateIssueSchema } from "./issueSchema";
import { createAlertSchema, updateAlertSchema } from "@/core/community/alerts/schemas/alertSchema";

const UUID = "123e4567-e89b-42d3-a456-426614174000";

const validIssue = {
  location_id: UUID,
  category: "buraco_via",
  title: "Buraco enorme na via",
  description: "Buraco profundo ocupando meia pista da rua.",
};

const validAlert = {
  category: "acidente_grave",
  location_id: UUID,
  description: "Acidente com dois carros bloqueando a via agora.",
  seen_personally: true,
  started_at_approx: "just_now",
  is_happening_now: true,
  still_risky: true,
  confirm_real: true,
  confirm_no_ops: true,
  confirm_consequences: true,
};

describe("schemas de issue/alerta medem o texto aparado (RPC faz btrim antes de medir)", () => {
  it("issue: título só de espaços não passa no mínimo", () => {
    const result = createIssueSchema.safeParse({ ...validIssue, title: "          " });
    expect(result.success).toBe(false);
  });

  it("issue: descrição curta cercada de espaços não passa no mínimo", () => {
    const result = createIssueSchema.safeParse({
      ...validIssue,
      description: "          curta          ",
    });
    expect(result.success).toBe(false);
  });

  it("issue: válido com espaços nas pontas é aparado no payload", () => {
    const result = createIssueSchema.safeParse({
      ...validIssue,
      title: `  ${validIssue.title}  `,
      description: `  ${validIssue.description}  `,
      address_reference: "  perto da praça  ",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.title).toBe(validIssue.title);
      expect(result.data.description).toBe(validIssue.description);
      expect(result.data.address_reference).toBe("perto da praça");
    }
  });

  it("updateIssue: título só de espaços não passa", () => {
    expect(updateIssueSchema.safeParse({ title: "          " }).success).toBe(false);
  });

  it("alerta: descrição só de espaços não passa no mínimo", () => {
    const result = createAlertSchema.safeParse({ ...validAlert, description: "                    " });
    expect(result.success).toBe(false);
  });

  it("alerta: válido com espaços nas pontas é aparado no payload", () => {
    const result = createAlertSchema.safeParse({
      ...validAlert,
      description: `  ${validAlert.description}  `,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.description).toBe(validAlert.description);
    }
  });

  it("updateAlert: descrição só de espaços não passa", () => {
    expect(updateAlertSchema.safeParse({ description: "                    " }).success).toBe(false);
  });
});
