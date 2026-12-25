import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AdminPanelGate } from "./AdminPanelGate";
import {
  isFederatedDomainEnabled,
  resolveFederatedDomainRoute,
} from "./moderation/FederatedModerationQueue";

describe("AdminPanelGate", () => {
  it("does not mount panels of paused modules (no fetch, no mutation UI)", () => {
    render(
      <AdminPanelGate panel="operacoes.mobility-rollout">
        <button type="button">Salvar controles</button>
      </AdminPanelGate>,
    );
    expect(screen.queryByText("Salvar controles")).toBeNull();
  });

  it("mounts panels whose owner module/capability is active", () => {
    render(
      <AdminPanelGate panel="moderacao.trust">
        <p>Fila de confiança</p>
      </AdminPanelGate>,
    );
    expect(screen.getByText("Fila de confiança")).toBeTruthy();
  });
});

describe("federated moderation domain gate", () => {
  it("hides domains owned by paused modules and their dead links", () => {
    for (const domain of [
      "community_content",
      "classified",
      "vaga",
      "ride",
      "group_message",
      "community_direct",
      "community_alert",
      "community_issue",
    ] as const) {
      expect(isFederatedDomainEnabled(domain)).toBe(false);
      expect(resolveFederatedDomainRoute(domain)).toBeNull();
    }
  });

  it("keeps live domains with routes resolved from the navigation SSOT", () => {
    expect(isFederatedDomainEnabled("review")).toBe(true);
    expect(resolveFederatedDomainRoute("review")).toBe("/admin/servicos");
    expect(isFederatedDomainEnabled("business_profile")).toBe(true);
    expect(resolveFederatedDomainRoute("business_profile")).toBe(
      "/admin/empresas",
    );
  });
});
