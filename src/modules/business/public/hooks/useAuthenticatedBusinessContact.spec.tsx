import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicBusinessSnapshot } from "@/core/business/types/publicSnapshots";

const session = vi.hoisted(() => ({ userId: null as string | null }));
const readContact = vi.hoisted(() => vi.fn());

vi.mock("@/core/session/hooks/useSessionUserId", () => ({
  useSessionUserId: () => session.userId,
}));
vi.mock("@/core/contact", () => ({
  EntityContactService: { getVisibleForEntity: readContact },
}));

import { useAuthenticatedBusinessContact } from "./useAuthenticatedBusinessContact";

const snapshot = {
  identity: { businessId: "data-1" },
  institutional: { name: "Loja", business: { id: "p-1", business_data_id: "data-1" } },
} as unknown as PublicBusinessSnapshot;

function createWrapper() {
  const client = new QueryClient();
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe("contato da empresa separado da página pública", () => {
  beforeEach(() => {
    session.userId = null;
    readContact.mockReset();
  });

  it("visitante vê a página sem consultar o contato", () => {
    const { result } = renderHook(() => useAuthenticatedBusinessContact(snapshot), {
      wrapper: createWrapper(),
    });
    expect(result.current.data).toBe(snapshot);
    expect(result.current.isContactLoading).toBe(false);
    expect(readContact).not.toHaveBeenCalled();
  });

  it("com sessão, a página aparece antes e o contato entra depois", async () => {
    session.userId = "u-1";
    let release: (value: { whatsapp: string }) => void = () => undefined;
    readContact.mockReturnValue(new Promise((resolve) => { release = resolve; }));
    const { result } = renderHook(() => useAuthenticatedBusinessContact(snapshot), {
      wrapper: createWrapper(),
    });
    expect(result.current.data).toBe(snapshot);
    expect(result.current.isContactLoading).toBe(true);

    release({ whatsapp: "contato-de-teste" });
    await waitFor(() => expect(result.current.isContactLoading).toBe(false));
    expect(result.current.data?.institutional.whatsapp).toBe("contato-de-teste");
    expect(result.current.data?.institutional.business.whatsapp).toBe("contato-de-teste");
    expect(readContact).toHaveBeenCalledWith("business", "data-1");
  });
});
