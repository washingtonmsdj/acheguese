import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AlertCard } from "./AlertCard";
import type { CommunityAlertPublic } from "../domain/types";

vi.mock("./AlertReportDialog", () => ({
  AlertReportDialog: () => null,
}));

const alert: CommunityAlertPublic = {
  id: "alert-1",
  author_profile_id: "profile-1",
  category: "risco_na_via",
  status: "ativo",
  location_id: "location-1",
  latitude: null,
  longitude: null,
  neighborhood_display: "Centro",
  city: "Salvador",
  description: "Via interditada próximo à praça.",
  seen_personally: true,
  started_at_approx: "just_now",
  is_happening_now: true,
  still_risky: true,
  expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  report_count: 0,
  edit_count: 0,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  ended_at: undefined,
  removed_at: undefined,
};

describe("AlertCard — sem corroboração inventada", () => {
  it("não exibe botões de confirmação/contestação sem persistência", () => {
    render(<AlertCard alert={alert} />);

    // Não existe serviço/RPC de confirmação ou contestação de alerta:
    // botão que só incrementa contador local afirma corroboração falsa.
    expect(screen.queryByRole("button", { name: /vi isso/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /não procede/i })).toBeNull();
  });

  it("mantém o conteúdo real do alerta e a denúncia", () => {
    render(<AlertCard alert={alert} />);

    expect(screen.getByText("Via interditada próximo à praça.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /reportar abuso/i })).toBeTruthy();
  });
});
