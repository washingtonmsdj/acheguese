import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { DriverReviewDialog } from "../DriverReviewDialog";
import type { DriverRequest } from "../../../sections/types";

function driver(overrides: Partial<DriverRequest>): DriverRequest {
  return {
    id: "d1",
    profile_id: "d1",
    name: "Motorista Teste",
    is_online: false,
    rating: 0,
    total_rides: 0,
    created_at: "2026-01-01T00:00:00.000Z",
    verification_status: "pending",
    is_suspended: false,
    license_number: "12345678901",
    license_category: "B",
    license_state: "BA",
    vehicle_model: "Onix",
    vehicle_plate: "ABC1D23",
    ...overrides,
  };
}

function renderDialog(d: DriverRequest) {
  const onApprove = vi.fn();
  const onReject = vi.fn();
  render(
    <TooltipProvider>
      <DriverReviewDialog
        open
        onOpenChange={vi.fn()}
        driver={d}
        rejectionReason=""
        onRejectionReasonChange={vi.fn()}
        onApprove={onApprove}
        onReject={onReject}
        processing={false}
      />
    </TooltipProvider>,
  );
  return { onApprove, onReject };
}

describe("DriverReviewDialog — gate de validade da CNH (onda 320B)", () => {
  it("CNH válida: aprovar habilitado e data sem deslocamento de fuso", () => {
    renderDialog(driver({ license_expiry: "2999-01-01" }));
    expect(screen.getByText("01/01/2999")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Aprovar Motorista/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["2020-01-01", /Vencida em 01\/01\/2020/, /CNH está vencida/],
    [null, /Não informada/, /validade da CNH não foi informada/],
    ["31/12/2999", /Data inválida/, /validade da CNH está ilegível/],
    ["2999-02-30", /Data inválida/, /validade da CNH está ilegível/],
  ])(
    "CNH %s: aprovar bloqueado, rejeitar segue possível",
    (license_expiry, label, reason) => {
      renderDialog(driver({ license_expiry }));
      expect(screen.getByText(label)).toBeTruthy();
      expect(screen.getByRole("alert").textContent).toMatch(reason);
      expect(
        (screen.getByRole("button", { name: /Aprovar Motorista/ }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
      expect(
        (screen.getByRole("button", { name: /Rejeitar/ }) as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    },
  );

  it("campos vazios não viram fato em branco na revisão", () => {
    renderDialog(
      driver({
        license_expiry: "2999-01-01",
        vehicle_model: "  ",
        license_number: "",
      }),
    );
    expect(screen.getByText("Modelo não informado")).toBeTruthy();
    expect(screen.getByText("Não informado")).toBeTruthy();
  });
});
