/**
 * Salvar controles de mobilidade do AdminOperacoes (Onda 10 / D25):
 * grava SOMENTE o que mudou em relacao ao estado carregado e, se uma
 * escrita falhar no meio, nomeia o que ja persistiu — o salvar antigo
 * gravava os dois toggles sempre (congelando heranca) e o toast generico
 * escondia o meio-salvar. Sem migration; atomicidade real exige RPC
 * transacional pos-#660.
 */
export interface MobilityControls {
  moduleEnabled: boolean;
  motoboyEnabled: boolean;
}

/** Baseline carregado, amarrado a localizacao de onde foi lido (Onda 13). */
export interface LoadedMobilityControls extends MobilityControls {
  locationId: string;
}

/**
 * Baseline so e utilizavel se foi lido com sucesso PARA a localizacao
 * ativa. Falha de leitura invalida (null) e troca de localizacao torna o
 * baseline anterior inutilizavel: salvar comparando contra estado de
 * outra localizacao gravaria toggles errados (residual Onda 10).
 */
export function isMobilityBaselineUsable(
  loaded: LoadedMobilityControls | null,
  activeLocationId: string | null,
): loaded is LoadedMobilityControls {
  return (
    loaded !== null &&
    activeLocationId !== null &&
    loaded.locationId === activeLocationId
  );
}

export interface SaveMobilityControlsResult {
  /** Rotulos do que foi persistido, na ordem gravada. */
  persisted: string[];
  /** Rotulo do controle cuja escrita falhou, se houve falha. */
  failed: string | null;
  error: unknown;
}

export async function saveChangedMobilityControls(input: {
  locationId: string;
  loaded: MobilityControls;
  next: MobilityControls;
  setMobilityEnabled: (locationId: string, enabled: boolean) => Promise<void>;
  setMotoboyEnabled: (locationId: string, enabled: boolean) => Promise<void>;
}): Promise<SaveMobilityControlsResult> {
  const persisted: string[] = [];
  const steps: Array<{ label: string; run: () => Promise<void> }> = [];

  if (input.next.moduleEnabled !== input.loaded.moduleEnabled) {
    steps.push({
      label: "módulo de mobilidade",
      run: () =>
        input.setMobilityEnabled(input.locationId, input.next.moduleEnabled),
    });
  }
  if (input.next.motoboyEnabled !== input.loaded.motoboyEnabled) {
    steps.push({
      label: "modo motoboy",
      run: () =>
        input.setMotoboyEnabled(input.locationId, input.next.motoboyEnabled),
    });
  }

  for (const step of steps) {
    try {
      await step.run();
      persisted.push(step.label);
    } catch (error) {
      return { persisted, failed: step.label, error };
    }
  }

  return { persisted, failed: null, error: null };
}
