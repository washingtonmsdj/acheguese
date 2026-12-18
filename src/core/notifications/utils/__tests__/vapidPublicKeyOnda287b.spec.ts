import { describe, expect, it } from "vitest";
import { decodeVapidPublicKey } from "../vapidPublicKey";

// Onda 287B (mensagens/push): chave VAPID fora do contrato Web Push é
// configuração inválida do servidor, não erro opaco do navegador.
// Antes, qualquer string não vazia (demo/placeholder/truncada) chegava ao
// pushManager.subscribe e morria em InvalidAccessError cru.

const VALID_KEY =
  "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

describe("decodeVapidPublicKey", () => {
  it("aceita ponto P-256 não comprimido em base64url (65 bytes, 0x04)", () => {
    const bytes = decodeVapidPublicKey(VALID_KEY);
    expect(bytes).not.toBeNull();
    expect(bytes?.length).toBe(65);
    expect(bytes?.[0]).toBe(0x04);
  });

  it("aceita padding opcional e espaços nas bordas", () => {
    expect(decodeVapidPublicKey(`  ${VALID_KEY}=  `)?.length).toBe(65);
  });

  it.each([
    ["demo/placeholder", "demo-vapid-key"],
    ["vazia", ""],
    ["só espaços", "   "],
    ["truncada", VALID_KEY.slice(0, 40)],
    ["longa demais", `${VALID_KEY}AAAA`],
    ["base64 padrão com + e /", VALID_KEY.replace("-", "+").replace("_", "/")],
    ["espaço interno", `${VALID_KEY.slice(0, 20)} ${VALID_KEY.slice(20)}`],
    ["comprimento base64 impossível", "AAAAA"],
  ])("rejeita chave %s", (_label, value) => {
    expect(decodeVapidPublicKey(value)).toBeNull();
  });

  it("rejeita 65 bytes sem o prefixo 0x04 (ponto comprimido/outro formato)", () => {
    const bytes = new Uint8Array(65).fill(7);
    const encoded = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    expect(decodeVapidPublicKey(encoded)).toBeNull();
  });

  it.each([null, undefined, 42, {}, []])(
    "rejeita não-string %s",
    (value) => {
      expect(decodeVapidPublicKey(value)).toBeNull();
    },
  );
});
