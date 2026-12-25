import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase";
import {
  createChat,
  markMessagesAsRead,
  sendMessage,
} from "../chat.mutations";

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: vi.fn() },
}));

const mockedRpc = vi.mocked(
  (supabase as unknown as { rpc: ReturnType<typeof vi.fn> }).rpc,
);

const RIDE_ID = "123e4567-e89b-42d3-a456-426614174000";

function sentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "msg-1",
    chat_id: "chat-1",
    sender_profile_id: "profile-1",
    message: "Cheguei no ponto",
    is_system_message: false,
    read_at: null,
    created_at: "2026-04-19T10:00:00Z",
    ...overrides,
  };
}

describe("chat da corrida: recibos das mutations julgados (onda318b)", () => {
  beforeEach(() => {
    mockedRpc.mockReset();
  });

  it("envio provado: recibo com o texto enviado, comum e nao lido resolve", async () => {
    mockedRpc.mockResolvedValue({ data: sentRow(), error: null });
    await expect(
      sendMessage({ ride_id: RIDE_ID, message: "  Cheguei no ponto  " }),
    ).resolves.toMatchObject({ id: "msg-1", message: "Cheguei no ponto" });
    expect(mockedRpc).toHaveBeenCalledWith("send_ride_chat_message", {
      p_ride_id: RIDE_ID,
      p_message: "Cheguei no ponto",
    });
  });

  it("recibo de outro texto nao vira a mensagem enviada", async () => {
    mockedRpc.mockResolvedValue({
      data: sentRow({ message: "Outra mensagem" }),
      error: null,
    });
    await expect(
      sendMessage({ ride_id: RIDE_ID, message: "Cheguei no ponto" }),
    ).rejects.toThrow("Resposta invalida ao enviar mensagem");
  });

  it("mensagem de sistema nao vira recibo do envio do usuario", async () => {
    mockedRpc.mockResolvedValue({
      data: sentRow({ is_system_message: true }),
      error: null,
    });
    await expect(
      sendMessage({ ride_id: RIDE_ID, message: "Cheguei no ponto" }),
    ).rejects.toThrow("Resposta invalida ao enviar mensagem");
  });

  it("recibo ja lido (ou read_at sujo) nao e a linha recem-inserida", async () => {
    mockedRpc.mockResolvedValue({
      data: sentRow({ read_at: "2026-04-19T10:01:00Z" }),
      error: null,
    });
    await expect(
      sendMessage({ ride_id: RIDE_ID, message: "Cheguei no ponto" }),
    ).rejects.toThrow("Resposta invalida ao enviar mensagem");

    mockedRpc.mockResolvedValue({
      data: sentRow({ read_at: "nao-e-data" }),
      error: null,
    });
    await expect(
      sendMessage({ ride_id: RIDE_ID, message: "Cheguei no ponto" }),
    ).rejects.toThrow("Resposta invalida ao enviar mensagem");
  });

  it("corrida em branco ou texto acima do teto nem chama a RPC", async () => {
    await expect(
      sendMessage({ ride_id: "  ", message: "oi" }),
    ).rejects.toThrow();
    await expect(
      sendMessage({ ride_id: RIDE_ID, message: "a".repeat(2001) }),
    ).rejects.toThrow();
    expect(mockedRpc).not.toHaveBeenCalled();
  });

  it("marcar como lida: contagem inteira nao-negativa e sucesso provado", async () => {
    mockedRpc.mockResolvedValue({ data: 0, error: null });
    await expect(markMessagesAsRead(RIDE_ID)).resolves.toBeUndefined();
    mockedRpc.mockResolvedValue({ data: 3, error: null });
    await expect(markMessagesAsRead(RIDE_ID)).resolves.toBeUndefined();
  });

  it("marcar como lida: sem contagem provada nao e sucesso", async () => {
    for (const data of [null, "3", -1, 1.5, true]) {
      mockedRpc.mockResolvedValue({ data, error: null });
      await expect(markMessagesAsRead(RIDE_ID)).rejects.toThrow(
        "Resposta invalida ao marcar mensagens como lidas",
      );
    }
  });

  it("marcar como lida: corrida em branco nem chama a RPC; erro propaga", async () => {
    await expect(markMessagesAsRead(" ")).rejects.toThrow();
    expect(mockedRpc).not.toHaveBeenCalled();

    const rpcError = { message: "participant_required" };
    mockedRpc.mockResolvedValue({ data: null, error: rpcError });
    await expect(markMessagesAsRead(RIDE_ID)).rejects.toBe(rpcError);
  });

  it("criar chat segue amarrado a corrida pedida (regressao)", async () => {
    const chatRow = {
      id: "chat-1",
      ride_id: RIDE_ID,
      created_at: "2026-04-19T10:00:00Z",
      updated_at: "2026-04-19T10:00:00Z",
    };
    mockedRpc.mockResolvedValue({ data: chatRow, error: null });
    await expect(createChat(RIDE_ID)).resolves.toMatchObject({ id: "chat-1" });

    mockedRpc.mockResolvedValue({
      data: { ...chatRow, ride_id: "outra-corrida" },
      error: null,
    });
    await expect(createChat(RIDE_ID)).rejects.toThrow(
      "Resposta invalida ao criar chat",
    );
  });
});
