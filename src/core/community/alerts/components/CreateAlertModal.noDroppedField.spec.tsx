import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../hooks/useCreateAlert", () => ({
  RPC_ERROR_MESSAGES: {},
  useCreateAlert: () => ({
    mutateAsync: vi.fn(async () => ({ success: true })),
    isPending: false,
  }),
}));

import { CreateAlertModal } from "./CreateAlertModal";
import { createAlertSchema } from "../schemas/alertSchema";

const LOCATION_ID = "123e4567-e89b-12d3-a456-426614174000";

describe("CreateAlertModal — nenhum campo coletado é descartado no envio", () => {
  it("etapa de localização não pede referência que o payload/RPC não persiste", async () => {
    render(
      <CreateAlertModal
        open
        onClose={vi.fn()}
        city="Salvador"
        neighborhood="Pituba"
        locationId={LOCATION_ID}
      />,
    );

    fireEvent.click(screen.getByText("Assalto em andamento"));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    await waitFor(() =>
      expect(screen.getByText(/Confirme a região aproximada/)).toBeTruthy(),
    );
    expect(screen.queryByLabelText(/Referência aproximada/)).toBeNull();
    expect(screen.queryByPlaceholderText(/próximo ao parque/)).toBeNull();
  });

  it("schema do formulário não carrega location_reference (sem coluna/RPC no servidor)", () => {
    const parsed = createAlertSchema.parse({
      category: "assalto_em_andamento",
      location_id: LOCATION_ID,
      location_reference: "perto do mercado",
      description: "Assalto em andamento na praça central agora.",
      seen_personally: true,
      started_at_approx: "just_now",
      is_happening_now: true,
      still_risky: true,
      confirm_real: true,
      confirm_no_ops: true,
      confirm_consequences: true,
    });
    expect(parsed).not.toHaveProperty("location_reference");
  });
});
