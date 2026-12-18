import { beforeEach, describe, expect, it, vi } from "vitest";

const { pageResult, rangeCalls, orderCalls } = vi.hoisted(() => ({
  pageResult: vi.fn(),
  rangeCalls: vi.fn(),
  orderCalls: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      let from = 0;
      let to = 0;
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.order = (column: string) => {
        orderCalls(column);
        return chain;
      };
      chain.range = (f: number, t: number) => {
        from = f;
        to = t;
        rangeCalls(f, t);
        return chain;
      };
      chain.maybeSingle = () => Promise.resolve({ data: null, error: null });
      chain.then = (
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve(pageResult(from, to)).then(resolve, reject);
      return chain;
    },
  },
}));

import { getMessages } from "../chat.queries";

function row(index: number) {
  return {
    id: `msg-${String(index).padStart(5, "0")}`,
    chat_id: "chat-1",
    sender_profile_id: "profile-1",
    message: `mensagem ${index}`,
    is_system_message: false,
    read_at: null,
    created_at: new Date(1_700_000_000_000 + index * 1000).toISOString(),
  };
}

describe("onda300b: mensagens do chat da corrida, leitura exaustiva e honesta", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("pagina ate esgotar: chat com 1001 mensagens nao trunca no teto", async () => {
    const all = Array.from({ length: 1001 }, (_, i) => row(i));
    pageResult.mockImplementation((from: number, to: number) => ({
      data: all.slice(from, to + 1),
      error: null,
    }));

    const messages = await getMessages("chat-1");

    expect(messages).toHaveLength(1001);
    expect(messages[0].id).toBe("msg-00000");
    expect(messages[1000].id).toBe("msg-01000");
    expect(rangeCalls.mock.calls.length).toBeGreaterThan(1);
    // desempate estavel entre paginas
    expect(orderCalls.mock.calls.map((c) => c[0])).toContain("id");
  });

  it("payload nulo sem erro lanca (nunca [] = sem mensagens)", async () => {
    pageResult.mockReturnValue({ data: null, error: null });
    await expect(getMessages("chat-1")).rejects.toThrow(/payload nulo/);
  });

  it("erro em pagina posterior propaga, sem devolver parcial como total", async () => {
    const all = Array.from({ length: 600 }, (_, i) => row(i));
    pageResult.mockImplementation((from: number, to: number) =>
      from === 0
        ? { data: all.slice(from, to + 1), error: null }
        : { data: null, error: { message: "rls denied", code: "42501" } },
    );
    await expect(getMessages("chat-1")).rejects.toMatchObject({
      message: "rls denied",
    });
  });

  it("chat sem mensagens comprovado continua []", async () => {
    pageResult.mockReturnValue({ data: [], error: null });
    await expect(getMessages("chat-1")).resolves.toEqual([]);
  });

  it("linha de outro chat nao entra (vinculo provado)", async () => {
    pageResult.mockReturnValue({
      data: [row(0), { ...row(1), chat_id: "chat-2" }],
      error: null,
    });
    const messages = await getMessages("chat-1");
    expect(messages.map((m) => m.id)).toEqual(["msg-00000"]);
  });
});
