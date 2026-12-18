import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Paineis admin de mobilidade fail-closed (Onda 7 / Mobilidade B, D18):
 * antes nasciam com useState(true) e loading=false — o toggle afirmava
 * "motoboy ligado" antes da leitura e, se a leitura falhasse, o Salvar
 * podia gravar "ligado" por omissao. Agora: nasce carregando/desligado,
 * erro de leitura mantem desligado e Salvar/toggle ficam travados ate
 * uma leitura confirmada. Onda 15 (SSOT D36): painel gemeo de
 * modules/admin removido (sem consumidor); resta o de core/admin,
 * consumido por AdminMotoristasTabsSection.
 */
type AdminState = { configuredEnabled: boolean; mobilityActive: boolean };

const state = vi.hoisted(() => ({
  mode: "pending" as
    | "pending"
    | "reject"
    | "true"
    | "false"
    | "preconfigured"
    | "deferred",
  location: { id: "loc-1", name: "Centro" } as {
    id: string;
    name: string;
  } | null,
  pendingReads: [] as Array<{
    locationId: string;
    resolve: (value: AdminState) => void;
    reject: (error: Error) => void;
  }>,
  setCalls: [] as Array<[string, boolean]>,
}));

function makeService() {
  return {
    getMotoboyAdminState: (locationId: string): Promise<AdminState> => {
      if (state.mode === "deferred") {
        return new Promise<AdminState>((resolve, reject) => {
          state.pendingReads.push({ locationId, resolve, reject });
        });
      }
      if (state.mode === "pending") {
        return new Promise(() => {});
      }
      if (state.mode === "reject") {
        return Promise.reject(new Error("rollout indisponivel"));
      }
      if (state.mode === "preconfigured") {
        return Promise.resolve({
          configuredEnabled: true,
          mobilityActive: false,
        });
      }
      return Promise.resolve({
        configuredEnabled: state.mode === "true",
        mobilityActive: true,
      });
    },
    setMotoboyEnabled: async (locationId: string, enabled: boolean) => {
      state.setCalls.push([locationId, enabled]);
    },
  };
}

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/core/location", () => ({
  useLocationContext: () => ({
    activeLocation: state.location,
  }),
}));

vi.mock("@/core/admin/services/AdminMobilityRuntimeService", () => ({
  adminMobilityRuntimeService: makeService(),
}));

import { MobilitySettingsPanel as Panel } from "@/core/admin/components/MobilitySettingsPanel";

describe("MobilitySettingsPanel fail-closed (core/admin)", () => {
  beforeEach(() => {
    state.mode = "pending";
    state.location = { id: "loc-1", name: "Centro" };
    state.pendingReads = [];
    state.setCalls = [];
  });

  it("nasce carregando: nenhum toggle afirmando ligado antes da leitura", () => {
    render(<Panel />);
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /salvar/i }),
    ).not.toBeInTheDocument();
  });

  it("erro de leitura: toggle desligado e travado, salvar travado e nada gravado", async () => {
    state.mode = "reject";
    render(<Panel />);

    const toggle = (await screen.findAllByRole("switch"))[0];
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).toBeDisabled();

    const save = screen.getByRole("button", { name: /salvar/i });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(state.setCalls).toEqual([]);
  });

  it("leitura confirma ligado: toggle ligado e destravado", async () => {
    state.mode = "true";
    render(<Panel />);

    const toggle = (await screen.findAllByRole("switch"))[0];
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(toggle).not.toBeDisabled();
    expect(screen.getByRole("button", { name: /salvar/i })).not.toBeDisabled();
  });

  it("pre-configurado: toggle ligado mas texto diz mobilidade inativa", async () => {
    state.mode = "preconfigured";
    render(<Panel />);

    const toggle = (await screen.findAllByRole("switch"))[0];
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByText(/pre-configurado, mobilidade inativa/i),
    ).toBeInTheDocument();
  });

  it("leitura confirma desligado: toggle desligado e destravado", async () => {
    state.mode = "false";
    render(<Panel />);

    const toggle = (await screen.findAllByRole("switch"))[0];
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).not.toBeDisabled();
    expect(screen.getByRole("button", { name: /salvar/i })).not.toBeDisabled();
  });

  // Onda 14: baseline sob troca de localizacao. A resposta da leitura
  // antiga (loc-1) chegando depois da nova (loc-2) nao pode sobrescrever
  // o estado exibido nem o valor salvo na localizacao ativa.
  it("sucesso tardio da localizacao antiga nao sobrescreve a nova", async () => {
    state.mode = "deferred";
    const { rerender } = render(<Panel />);
    expect(state.pendingReads.map((read) => read.locationId)).toEqual([
      "loc-1",
    ]);

    state.location = { id: "loc-2", name: "Pituba" };
    rerender(<Panel />);
    expect(state.pendingReads.map((read) => read.locationId)).toEqual([
      "loc-1",
      "loc-2",
    ]);

    await act(async () => {
      state.pendingReads[1].resolve({
        configuredEnabled: false,
        mobilityActive: true,
      });
    });
    await act(async () => {
      state.pendingReads[0].resolve({
        configuredEnabled: true,
        mobilityActive: true,
      });
    });

    const toggle = (await screen.findAllByRole("switch"))[0];
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).not.toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /salvar/i }));
    expect(state.setCalls).toEqual([["loc-2", false]]);
  });

  it("sucesso tardio da antiga nao destrava painel cuja leitura nova falhou", async () => {
    state.mode = "deferred";
    const { rerender } = render(<Panel />);

    state.location = { id: "loc-2", name: "Pituba" };
    rerender(<Panel />);

    await act(async () => {
      state.pendingReads[1].reject(new Error("rollout indisponivel"));
    });
    await act(async () => {
      state.pendingReads[0].resolve({
        configuredEnabled: true,
        mobilityActive: true,
      });
    });

    const toggle = (await screen.findAllByRole("switch"))[0];
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).toBeDisabled();
    const save = screen.getByRole("button", { name: /salvar/i });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(state.setCalls).toEqual([]);
  });

  it("falha tardia da antiga nao trava painel ja confirmado na nova", async () => {
    state.mode = "deferred";
    const { rerender } = render(<Panel />);

    state.location = { id: "loc-2", name: "Pituba" };
    rerender(<Panel />);

    await act(async () => {
      state.pendingReads[1].resolve({
        configuredEnabled: true,
        mobilityActive: true,
      });
    });
    await act(async () => {
      state.pendingReads[0].reject(new Error("rollout indisponivel"));
    });

    const toggle = (await screen.findAllByRole("switch"))[0];
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(toggle).not.toBeDisabled();
    expect(screen.getByRole("button", { name: /salvar/i })).not.toBeDisabled();
  });
});
