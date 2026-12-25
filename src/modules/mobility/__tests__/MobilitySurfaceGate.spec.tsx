import { afterEach, describe, expect, it, vi } from "vitest";
import { isMobilitySurfaceEnabled } from "@/app/config/mobilitySurfaceScope";
import {
  renderCentralMobilityRoutes,
  renderPublicMobilityRoutes,
} from "@/app/routes/sections/mobilityRouteSections";

describe("mobilidade pausada", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("não monta rota nenhuma por padrão", () => {
    expect(isMobilitySurfaceEnabled()).toBe(false);
    expect(renderPublicMobilityRoutes()).toBeNull();
    expect(renderCentralMobilityRoutes()).toBeNull();
  });

  it("a chave de desenvolvimento não abre nada em build", () => {
    vi.stubEnv("VITE_MOBILITY_PREVIEW", "true");
    vi.stubEnv("DEV", false);
    expect(isMobilitySurfaceEnabled()).toBe(false);
    vi.stubEnv("DEV", true);
    expect(isMobilitySurfaceEnabled()).toBe(true);
  });
});
