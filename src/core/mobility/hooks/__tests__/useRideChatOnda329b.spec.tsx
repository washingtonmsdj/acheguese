/**
 * Onda 329B — Mobilidade-1: chat da corrida nao mistura corridas.
 *
 * Defeitos na base: trocar de corrida mantinha as mensagens da anterior
 * (merge do historico novo sobre o estado velho, sem reset); envio em
 * andamento da corrida anterior entrava no chat da nova; enviar sem
 * corrida/texto resolvia como sucesso (o dialogo apagava o rascunho);
 * e falha de envio virava o `error` de carga, que o dialogo exibe como
 * "Erro ao carregar chat" e usa para desabilitar o input — um erro
 * transitorio de envio travava o chat ate reabrir.
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const chatService = vi.hoisted(() => ({
  getChatByRideId: vi.fn(),
  createChat: vi.fn(),
  getMessages: vi.fn(),
  sendMessage: vi.fn(),
  markMessagesAsRead: vi.fn(),
  subscribeToMessages: vi.fn(),
}));

vi.mock("@/core/mobility/services/ChatService", () => ({
  ChatService: chatService,
}));

import { useRideChat } from "../useRideChat";

function message(id: string, chatId: string, text: string) {
  return {
    id,
    chat_id: chatId,
    sender_profile_id: "profile-1",
    message: text,
    is_system_message: false,
    read_at: null,
    created_at: "2026-12-18T10:00:00.000Z",
  };
}

function chat(id: string, rideId: string) {
  return {
    id,
    ride_id: rideId,
    created_at: "2026-12-18T10:00:00.000Z",
    updated_at: "2026-12-18T10:00:00.000Z",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  chatService.subscribeToMessages.mockReturnValue({ unsubscribe: vi.fn() });
  chatService.getChatByRideId.mockImplementation(async (rideId: string) =>
    chat(`chat-${rideId}`, rideId),
  );
  chatService.getMessages.mockImplementation(async (chatId: string) => [
    message(`msg-${chatId}`, chatId, `historico ${chatId}`),
  ]);
});

describe("useRideChat onda329b", () => {
  it("trocar de corrida nao mantem mensagens da corrida anterior", async () => {
    const { result, rerender } = renderHook(
      ({ rideId }) => useRideChat({ rideId }),
      { initialProps: { rideId: "ride-a" } },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.messages.map((m) => m.id)).toEqual([
      "msg-chat-ride-a",
    ]);

    rerender({ rideId: "ride-b" });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.chat?.id).toBe("chat-ride-b");
    expect(result.current.messages.map((m) => m.id)).toEqual([
      "msg-chat-ride-b",
    ]);
  });

  it("historico com mensagem de outro chat e recusado, nao exibido", async () => {
    chatService.getMessages.mockResolvedValue([
      message("msg-x", "chat-outro", "de outra corrida"),
    ]);
    const { result } = renderHook(() => useRideChat({ rideId: "ride-a" }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.messages).toEqual([]);
    expect(result.current.error).toBeTruthy();
  });

  it("chat de outra corrida e recusado", async () => {
    chatService.getChatByRideId.mockResolvedValue(chat("chat-z", "ride-z"));
    const { result } = renderHook(() => useRideChat({ rideId: "ride-a" }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.chat).toBeNull();
    expect(result.current.messages).toEqual([]);
    expect(result.current.error).toBeTruthy();
    expect(chatService.getMessages).not.toHaveBeenCalled();
  });

  it("envio da corrida anterior nao entra no chat da nova", async () => {
    let resolveSend: (value: unknown) => void = () => {};
    chatService.sendMessage.mockReturnValue(
      new Promise((resolve) => {
        resolveSend = resolve;
      }),
    );
    const { result, rerender } = renderHook(
      ({ rideId }) => useRideChat({ rideId }),
      { initialProps: { rideId: "ride-a" } },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    let sendPromise: Promise<void> = Promise.resolve();
    act(() => {
      sendPromise = result.current.sendMessage("oi");
    });
    rerender({ rideId: "ride-b" });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      resolveSend(message("msg-enviada", "chat-ride-a", "oi"));
      await sendPromise;
    });
    expect(result.current.messages.map((m) => m.id)).toEqual([
      "msg-chat-ride-b",
    ]);
  });

  it("enviar sem corrida ou sem texto lanca, nao finge sucesso", async () => {
    const { result } = renderHook(() =>
      useRideChat({ rideId: "", enabled: false }),
    );
    await expect(result.current.sendMessage("oi")).rejects.toThrow();
    expect(chatService.sendMessage).not.toHaveBeenCalled();

    const { result: result2 } = renderHook(() =>
      useRideChat({ rideId: "ride-a" }),
    );
    await waitFor(() => expect(result2.current.loading).toBe(false));
    await expect(result2.current.sendMessage("   ")).rejects.toThrow();
    expect(chatService.sendMessage).not.toHaveBeenCalled();
  });

  it("falha de envio nao vira erro de carga nem apaga o historico", async () => {
    chatService.sendMessage.mockRejectedValue(new Error("rede caiu"));
    const { result } = renderHook(() => useRideChat({ rideId: "ride-a" }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await expect(result.current.sendMessage("oi")).rejects.toThrow();
    });
    expect(result.current.error).toBeNull();
    expect(result.current.sendError).toBeTruthy();
    expect(result.current.messages.map((m) => m.id)).toEqual([
      "msg-chat-ride-a",
    ]);
    expect(result.current.sending).toBe(false);
  });

  it("envio provado entra no chat e limpa sendError", async () => {
    chatService.sendMessage
      .mockRejectedValueOnce(new Error("rede caiu"))
      .mockResolvedValueOnce(message("msg-nova", "chat-ride-a", "oi"));
    const { result } = renderHook(() => useRideChat({ rideId: "ride-a" }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await expect(result.current.sendMessage("oi")).rejects.toThrow();
    });
    expect(result.current.sendError).toBeTruthy();

    await act(async () => {
      await result.current.sendMessage("oi");
    });
    expect(result.current.sendError).toBeNull();
    expect(result.current.messages.map((m) => m.id)).toContain("msg-nova");
  });
});
