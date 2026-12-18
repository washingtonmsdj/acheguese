import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
const fromRows = vi.fn();
const getCurrentUser = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({ order: () => fromRows() }),
        }),
      }),
    }),
  },
  readSupabaseFunctionHttpErrorBody: vi.fn(async () => null),
  resolveSupabaseFunctionErrorMessage: vi.fn(async () => null),
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: () => getCurrentUser() },
}));

import { PushService } from "../PushService";

const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SUB_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const OWNER_KEY = "acheguese:push-subscription-owner";

function browserSub(endpoint: string) {
  return {
    endpoint,
    unsubscribe: vi.fn(async () => true),
    toJSON: () => ({
      endpoint,
      keys: { p256dh: "p256dh-key", auth: "auth-key" },
    }),
  };
}

let existing: ReturnType<typeof browserSub> | null;
let fresh: ReturnType<typeof browserSub>;
const pushSubscribe = vi.fn(async () => fresh);

function installBrowser() {
  const registration = {
    pushManager: {
      getSubscription: vi.fn(async () => existing),
      subscribe: pushSubscribe,
    },
  };
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: vi.fn(async () => registration),
      getRegistration: vi.fn(async () => registration),
      ready: Promise.resolve(registration),
    },
  });
  Object.defineProperty(window, "PushManager", {
    configurable: true,
    value: function PushManager() {},
  });
  Object.defineProperty(window, "Notification", {
    configurable: true,
    value: {
      permission: "granted",
      requestPermission: vi.fn(async () => "granted"),
    },
  });
  vi.spyOn(PushService, "isSupported").mockReturnValue(true);
}

function invokeHappyPath() {
  invoke.mockImplementation(async (name: string) => {
    if (name === "get-push-config") {
      return { data: { vapidPublicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U" }, error: null };
    }
    if (name === "subscribe-push") {
      return { data: { success: true, subscriptionId: SUB_ID }, error: null };
    }
    if (name === "unsubscribe-push") {
      return { data: { success: true }, error: null };
    }
    throw new Error(`unexpected invoke ${name}`);
  });
}

describe("PushService dono do endpoint (troca de conta/logout)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    existing = null;
    fresh = browserSub("https://push.example/fresh");
    installBrowser();
    invokeHappyPath();
    fromRows.mockResolvedValue({ data: [], error: null });
    getCurrentUser.mockResolvedValue({ id: USER_B });
  });

  it("subscribe para dono divergente da sessão falha sem assinar nem chamar Edge", async () => {
    const result = await PushService.subscribe(USER_A);
    expect(result.success).toBe(false);
    expect(pushSubscribe).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("troca de conta: endpoint herdado morre antes e o novo é do dono atual", async () => {
    existing = browserSub("https://push.example/previous-owner");
    window.localStorage.setItem(OWNER_KEY, USER_A);

    const result = await PushService.subscribe(USER_B);

    expect(result.success).toBe(true);
    expect(existing.unsubscribe).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith(
      "subscribe-push",
      expect.objectContaining({
        body: expect.objectContaining({
          userId: USER_B,
          subscription: expect.objectContaining({
            endpoint: "https://push.example/fresh",
          }),
        }),
      }),
    );
    expect(window.localStorage.getItem(OWNER_KEY)).toBe(USER_B);
  });

  it("falha do servidor com endpoint novo faz rollback e não marca dono", async () => {
    invoke.mockImplementation(async (name: string) => {
      if (name === "get-push-config") {
        return { data: { vapidPublicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U" }, error: null };
      }
      return { data: null, error: new Error("boom") };
    });

    const result = await PushService.subscribe(USER_B);

    expect(result.success).toBe(false);
    expect(fresh.unsubscribe).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(OWNER_KEY)).toBeNull();
  });

  it("falha do servidor não destrói endpoint que já era do dono atual", async () => {
    existing = browserSub("https://push.example/fresh");
    fresh = existing;
    fromRows.mockResolvedValue({
      data: [{ id: SUB_ID, user_id: USER_B, endpoint: existing.endpoint, is_active: true }],
      error: null,
    });
    invoke.mockImplementation(async (name: string) => {
      if (name === "get-push-config") {
        return { data: { vapidPublicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U" }, error: null };
      }
      return { data: null, error: new Error("boom") };
    });

    const result = await PushService.subscribe(USER_B);

    expect(result.success).toBe(false);
    expect(existing.unsubscribe).not.toHaveBeenCalled();
  });

  it("logout: desativa no servidor e mata o endpoint no navegador", async () => {
    existing = browserSub("https://push.example/mine");
    window.localStorage.setItem(OWNER_KEY, USER_B);
    fromRows.mockResolvedValue({
      data: [{ id: SUB_ID, user_id: USER_B, endpoint: existing.endpoint, is_active: true }],
      error: null,
    });

    const result = await PushService.detachCurrentBrowserSubscription();

    expect(result.success).toBe(true);
    expect(invoke).toHaveBeenCalledWith("unsubscribe-push", {
      body: { subscriptionId: SUB_ID },
    });
    expect(existing.unsubscribe).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(OWNER_KEY)).toBeNull();
  });

  it("logout com servidor falhando: endpoint morre, mas sem falso sucesso", async () => {
    existing = browserSub("https://push.example/mine");
    fromRows.mockResolvedValue({
      data: [{ id: SUB_ID, user_id: USER_B, endpoint: existing.endpoint, is_active: true }],
      error: null,
    });
    invoke.mockResolvedValue({ data: null, error: new Error("down") });

    const result = await PushService.detachCurrentBrowserSubscription();

    expect(result.success).toBe(false);
    expect(existing.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("reconcile: marcador de outra conta desanexa; mesma conta é no-op", async () => {
    existing = browserSub("https://push.example/previous-owner");
    window.localStorage.setItem(OWNER_KEY, USER_A);

    await expect(
      PushService.reconcileBrowserSubscriptionOwner(USER_B),
    ).resolves.toBe(true);
    expect(existing.unsubscribe).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(OWNER_KEY)).toBeNull();

    window.localStorage.setItem(OWNER_KEY, USER_B);
    await expect(
      PushService.reconcileBrowserSubscriptionOwner(USER_B),
    ).resolves.toBe(false);
    expect(existing.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
