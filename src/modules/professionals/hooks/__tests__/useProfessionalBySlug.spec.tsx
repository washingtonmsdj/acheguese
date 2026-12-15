/**
 * #50 T1 — useProfessionalBySlug (página pública
 * /:state/:city/servicos/profissional/:slug).
 * Mock só na fronteira ProfessionalService; gate de parâmetros,
 * ordem dos argumentos e estados são reais.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  useProfessionalBySlug,
  type ProfessionalPublicProfile,
} from "../useProfessionalBySlug";

const service = vi.hoisted(() => ({ getPublicProfileBySlug: vi.fn() }));

vi.mock("@/core/professional/services", () => ({
  ProfessionalService: service,
}));

const profile: ProfessionalPublicProfile = {
  id: "prof-1",
  slug: "joao-eletricista",
  professional_name: "João Eletricista",
  description: null,
  service_category: "eletricista",
  service_subcategory: null,
  is_verified: true,
  is_accepting_clients: true,
  visibility: "public_listed",
  city: "Salvador",
  state: "BA",
  avatar_url: null,
  logo_url: null,
  certifications: null,
  experience_years: null,
  price_range: null,
};

function wrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

beforeEach(() => {
  service.getPublicProfileBySlug.mockReset();
});

describe("useProfessionalBySlug", () => {
  it("busca com (slug, uf, cidade) nessa ordem e expõe o perfil", async () => {
    service.getPublicProfileBySlug.mockResolvedValue(profile);
    const { result } = renderHook(
      () =>
        useProfessionalBySlug({
          uf: "ba",
          cidade: "salvador",
          slug: "joao-eletricista",
        }),
      { wrapper: wrapper() },
    );
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isSuccess).toBe(true), { timeout: 10000 });
    expect(result.current.data).toEqual(profile);
    expect(service.getPublicProfileBySlug).toHaveBeenCalledWith(
      "joao-eletricista",
      "ba",
      "salvador",
    );
  });

  it("perfil inexistente é sucesso com null (empty), não erro", async () => {
    service.getPublicProfileBySlug.mockResolvedValue(null);
    const { result } = renderHook(
      () => useProfessionalBySlug({ uf: "ba", cidade: "salvador", slug: "x" }),
      { wrapper: wrapper() },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true), { timeout: 10000 });
    expect(result.current.data).toBeNull();
    expect(result.current.isError).toBe(false);
  });

  it("parâmetro vazio ou enabled=false não busca", () => {
    const empty = renderHook(
      () => useProfessionalBySlug({ uf: "", cidade: "salvador", slug: "x" }),
      { wrapper: wrapper() },
    );
    expect(empty.result.current.fetchStatus).toBe("idle");
    const disabled = renderHook(
      () =>
        useProfessionalBySlug({
          uf: "ba",
          cidade: "salvador",
          slug: "x",
          enabled: false,
        }),
      { wrapper: wrapper() },
    );
    expect(disabled.result.current.fetchStatus).toBe("idle");
    expect(service.getPublicProfileBySlug).not.toHaveBeenCalled();
  });

  it("erro é exposto sem retry (retry: false do hook)", async () => {
    service.getPublicProfileBySlug.mockRejectedValue(new Error("fora do ar"));
    const { result } = renderHook(
      () => {
        const query = useProfessionalBySlug({
          uf: "ba",
          cidade: "salvador",
          slug: "x",
        });
        return { isError: query.isError, error: query.error };
      },
      { wrapper: wrapper() },
    );
    await waitFor(() => expect(result.current.isError).toBe(true), {
      timeout: 10000,
    });
    expect(result.current.error?.message).toBe("fora do ar");
    expect(service.getPublicProfileBySlug).toHaveBeenCalledTimes(1);
  });
});
