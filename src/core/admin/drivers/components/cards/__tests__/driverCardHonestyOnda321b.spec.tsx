/**
 * Onda 321B — mobilidade2 (admin/motoristas: card da lista honesto)
 *
 * A linha do servidor só é validada em profile_id/created_at antes de virar
 * DriverRequest (useDriverManagement faz `rating ?? 0`, `total_rides ?? 0`,
 * `is_suspended ?? false`, `name ?? "Motorista"` sem conferir tipo/valor).
 * O DriverCard afirmava o que viesse: status fora do domínio virava
 * "Pendente", `is_suspended: "false"` (string truthy) virava "Suspenso" com
 * botão Reativar, `is_online: "false"` virava "Online", nota 9.9/Infinity e
 * "2.5 corridas" eram exibidos como fato, data ilegível virava
 * "Invalid Date" e campos em branco apareciam vazios. Sem prova, o card
 * diz "indisponível" e não oferece ação de moderação.
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import type { DriverRequest } from "../../../sections/types";
import {
  formatDate,
  formatDateTime,
  getDriverInitials,
  isDriverOnline,
  isDriverPending,
  isDriverSuspended,
} from "../../../utils/driverHelpers";
import { DriverCard } from "../DriverCard";

function driver(patch: Record<string, unknown> = {}): DriverRequest {
  return {
    id: "d1",
    profile_id: "d1",
    name: "Ana Souza",
    avatar_url: null,
    vehicle_plate: "ABC1D23",
    vehicle_model: "Onix",
    is_online: false,
    rating: 4.5,
    total_rides: 12,
    created_at: "2026-01-15T12:00:00.000Z",
    neighborhood: "Centro",
    city: "Salvador",
    verification_status: "verified",
    is_suspended: false,
    ...patch,
  } as DriverRequest;
}

function renderCard(patch: Record<string, unknown> = {}) {
  const actions = {
    onReview: vi.fn(),
    onSuspend: vi.fn(),
    onReactivate: vi.fn(),
    onViewHistory: vi.fn(),
  };
  render(
    <TooltipProvider>
      <DriverCard driver={driver(patch)} actions={actions} />
    </TooltipProvider>,
  );
  return actions;
}

describe("DriverCard onda321b", () => {
  it("exibe fatos provados e oferece suspender", () => {
    renderCard();
    expect(screen.getByText("Verificado")).toBeTruthy();
    expect(screen.getByText("4.5")).toBeTruthy();
    expect(screen.getByText("12 corridas")).toBeTruthy();
    expect(screen.getByText(/15\/01\/2026/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Suspender/ })).toBeTruthy();
  });

  it("status fora do domínio não vira Pendente nem oferece ação", () => {
    renderCard({ verification_status: "in_review" });
    expect(screen.getByText("Status indisponível")).toBeTruthy();
    expect(screen.queryByText("Pendente")).toBeNull();
    expect(screen.queryByRole("button", { name: /Revisar|Suspender|Reativar/ })).toBeNull();
  });

  it("is_suspended string 'false' não vira Suspenso nem Reativar/Suspender", () => {
    renderCard({ is_suspended: "false" });
    expect(screen.queryByText("Suspenso")).toBeNull();
    expect(screen.getByText("Status indisponível")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Suspender|Reativar/ })).toBeNull();
  });

  it("suspensão provada continua Suspenso com Reativar/Histórico", () => {
    renderCard({ is_suspended: true });
    expect(screen.getByText("Suspenso")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Reativar/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Histórico/ })).toBeTruthy();
  });

  it("is_online string 'false' não vira Online; true provado vira", () => {
    const { unmount } = render(
      <TooltipProvider>
        <DriverCard
          driver={driver({ is_online: "false" })}
          actions={{ onReview: vi.fn(), onSuspend: vi.fn(), onReactivate: vi.fn(), onViewHistory: vi.fn() }}
        />
      </TooltipProvider>,
    );
    expect(screen.queryByText("Online")).toBeNull();
    unmount();
    renderCard({ is_online: true });
    expect(screen.getByText("Online")).toBeTruthy();
  });

  it.each([9.9, Number.POSITIVE_INFINITY, "4.5", Number.NaN])(
    "nota fora do contrato (%s) é indisponível, nunca exibida",
    (rating) => {
      renderCard({ rating });
      expect(screen.getByText("Nota indisponível")).toBeTruthy();
      expect(screen.queryByText(/9\.9|Infinity/)).toBeNull();
    },
  );

  it("nota 0 provada é sem avaliação (sem indisponível)", () => {
    renderCard({ rating: 0 });
    expect(screen.queryByText("Nota indisponível")).toBeNull();
  });

  it.each([2.5, "12", -3, Number.NaN])(
    "corridas fora do contrato (%s) são indisponíveis",
    (total_rides) => {
      renderCard({ total_rides });
      expect(screen.getByText("Corridas indisponíveis")).toBeTruthy();
      expect(screen.queryByText(/corridas$/)).toBeNull();
    },
  );

  it("data ilegível vira Data indisponível, nunca Invalid Date", () => {
    renderCard({ created_at: "lixo" });
    expect(screen.getByText("Data indisponível")).toBeTruthy();
    expect(screen.queryByText(/Invalid Date/)).toBeNull();
  });

  it("campos em branco viram não informado, sem N/A inventado", () => {
    renderCard({
      name: "  ",
      vehicle_model: "",
      vehicle_plate: " ",
      neighborhood: "Centro",
      city: "  ",
    });
    expect(screen.getByText("Nome não informado")).toBeTruthy();
    expect(screen.getByText("Modelo não informado")).toBeTruthy();
    expect(screen.getByText(/Placa: não informada/)).toBeTruthy();
    expect(screen.queryByText(/N\/A/)).toBeNull();
    expect(screen.getByText("Centro")).toBeTruthy();
  });

  it("pendente provado continua Pendente com Revisar Cadastro", () => {
    renderCard({ verification_status: "pending", total_rides: 0, rating: 0 });
    expect(screen.getByText("Pendente")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Revisar Cadastro/ })).toBeTruthy();
  });
});

describe("driverHelpers onda321b", () => {
  it("booleanos são estritos", () => {
    expect(isDriverSuspended(driver({ is_suspended: "false" }))).toBe(false);
    expect(isDriverSuspended(driver({ is_suspended: true }))).toBe(true);
    expect(isDriverPending(driver({ verification_status: "pending", is_suspended: null }))).toBe(false);
    expect(isDriverPending(driver({ verification_status: "pending", is_suspended: false }))).toBe(true);
    expect(isDriverOnline(driver({ is_online: "false" }))).toBe(false);
    expect(isDriverOnline(driver({ is_online: true, is_suspended: null }))).toBe(false);
    expect(isDriverOnline(driver({ is_online: true }))).toBe(true);
  });

  it("iniciais e datas fail-closed, sem deslocamento de fuso", () => {
    expect(getDriverInitials("  ana")).toBe("A");
    expect(getDriverInitials("")).toBe("?");
    expect(getDriverInitials(undefined as unknown as string)).toBe("?");
    expect(formatDate("2026-01-01")).toBe("01/01/2026");
    expect(formatDate("2026-02-30")).toBe("Data indisponível");
    expect(formatDate("lixo")).toBe("Data indisponível");
    expect(formatDateTime("lixo")).toBe("Data indisponível");
  });
});
