import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadProfileEditor: vi.fn(),
  saveProfileEditor: vi.fn(),
}));

vi.mock("@/core/session/hooks/useSessionUserId", () => ({
  useSessionUserId: () => "user-1",
}));

vi.mock("@/core/profiles/contexts/multi-profile-runtime-context", () => ({
  useMultiProfileContext: () => ({
    allProfiles: [{ id: "profile-1" }],
    refetch: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("@/core/profiles/services/multi-profile", () => ({
  MultiProfileService: {
    loadProfileEditor: mocks.loadProfileEditor,
    saveProfileEditor: mocks.saveProfileEditor,
  },
}));

import { useProfileEditor } from "../useProfileEditor";

function snapshot(handle: string) {
  return {
    success: true,
    data: {
      profile: {
        id: "profile-1",
        profile_type: "personal",
        handle: handle || null,
        updated_at: "2026-12-18T00:00:00Z",
      },
      baseForm: { display_name: "João" },
      editableUsername: handle,
      username: handle,
      originalUsername: handle,
      bizForm: {},
      proForm: {},
      drvForm: {},
    },
  };
}

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

async function renderEditor(handle: string) {
  mocks.loadProfileEditor.mockResolvedValue(snapshot(handle));
  const view = renderHook(() => useProfileEditor("profile-1"), { wrapper });
  await waitFor(() => expect(view.result.current.state).toBe("ready"));
  await waitFor(() => expect(view.result.current.username).toBe(handle));
  return view;
}

describe("useProfileEditor — apagar o nome de usuário (onda 298A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.saveProfileEditor.mockResolvedValue({
      success: true,
      data: { id: "profile-1" },
    });
  });

  it("recusa salvar com o campo apagado em vez de declarar sucesso mantendo o handle público", async () => {
    const { result } = await renderEditor("joao_silva");

    act(() => result.current.setUsername(""));
    let outcome: Awaited<ReturnType<typeof result.current.saveProfile>> | undefined;
    await act(async () => {
      outcome = await result.current.saveProfile();
    });

    expect(outcome?.success).toBe(false);
    expect(outcome?.error).toMatch(/nome de usuário/i);
    // Nenhuma mutação pode acontecer: nem base, nem extensão, nem handle.
    expect(mocks.saveProfileEditor).not.toHaveBeenCalled();
  });

  it("trata só espaços como apagado", async () => {
    const { result } = await renderEditor("joao_silva");

    act(() => result.current.setUsername("   "));
    let outcome: Awaited<ReturnType<typeof result.current.saveProfile>> | undefined;
    await act(async () => {
      outcome = await result.current.saveProfile();
    });

    expect(outcome?.success).toBe(false);
    expect(mocks.saveProfileEditor).not.toHaveBeenCalled();
  });

  it("salva normalmente mantendo o nome de usuário atual", async () => {
    const { result } = await renderEditor("joao_silva");

    let outcome: Awaited<ReturnType<typeof result.current.saveProfile>> | undefined;
    await act(async () => {
      outcome = await result.current.saveProfile();
    });

    expect(outcome?.success).toBe(true);
    expect(mocks.saveProfileEditor).toHaveBeenCalledTimes(1);
  });

  it("não bloqueia perfil pessoal que ainda não tem nome de usuário", async () => {
    const { result } = await renderEditor("");

    let outcome: Awaited<ReturnType<typeof result.current.saveProfile>> | undefined;
    await act(async () => {
      outcome = await result.current.saveProfile();
    });

    expect(outcome?.success).toBe(true);
    expect(mocks.saveProfileEditor).toHaveBeenCalledTimes(1);
  });
});
