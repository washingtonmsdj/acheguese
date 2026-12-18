// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./postDraftCrypto", () => ({
  decryptString: vi.fn(async (_scope: string, raw: string) => raw),
  encryptString: vi.fn(async (_scope: string, plaintext: string) => plaintext),
  isEncryptedEnvelope: vi.fn(() => false),
  purgeCryptoKey: vi.fn(async () => undefined),
}));

import {
  loadPostDraft,
  resolveDraftAutosaveAction,
  savePostDraft,
  type PostDraftPayload,
} from "./postDraft";

const PROFILE_ID = "profile-draft-test";
const STORAGE_KEY = `community:post-draft:v1:${PROFILE_ID}`;

const payload: PostDraftPayload = {
  intent: "discussao",
  distributionLevel: "neighborhood",
  genericDescription: "Rascunho territorial de teste",
  pollQuestion: "",
  pollOptions: ["", ""],
  problemLocation: "",
  problemCategory: "",
  problemSeverity: "media",
  problemRecurrence: "pontual",
  problemDescription: "",
  eventDate: "",
  eventTime: "",
  eventPlace: "",
  eventLimit: "",
  eventDescription: "",
};

describe("post draft timestamp contract", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it("writes only the canonical updatedAt timestamp", async () => {
    const saved = await savePostDraft(PROFILE_ID, payload);

    expect(saved).not.toBeNull();
    expect(saved?.updatedAt).toEqual(expect.any(Number));
    expect(saved).not.toHaveProperty("savedAt");

    const persisted = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? "{}",
    ) as Record<string, unknown>;
    expect(persisted.updatedAt).toEqual(expect.any(Number));
    expect(persisted).not.toHaveProperty("savedAt");
  });

  it("migrates legacy savedAt snapshots and rewrites canonical storage", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...payload,
        savedAt: 123456789,
      }),
    );

    const loaded = await loadPostDraft(PROFILE_ID);

    expect(loaded?.updatedAt).toBe(123456789);
    expect(loaded).not.toHaveProperty("savedAt");

    const rewritten = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? "{}",
    ) as Record<string, unknown>;
    expect(rewritten.updatedAt).toBe(123456789);
    expect(rewritten).not.toHaveProperty("savedAt");
  });
});
describe("post draft snapshot cast audit", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it.each([
    ["pollOptions nao-array", { pollOptions: "sim" }],
    ["texto nao-string", { genericDescription: 42 }],
    ["enum desconhecido", { distributionLevel: "planet" }],
    ["severidade desconhecida", { problemSeverity: "urgentissima" }],
    ["pollOptions com nao-string", { pollOptions: ["ok", 7] }],
  ])("descarta snapshot corrompido: %s", async (_label, corrupt) => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...payload, ...corrupt, updatedAt: 123456789 }),
    );
    await expect(loadPostDraft(PROFILE_ID)).resolves.toBeNull();
  });

  it("descarta chave desconhecida sem atravessar o cast", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...payload, updatedAt: 123456789, injected: "x" }),
    );
    const loaded = await loadPostDraft(PROFILE_ID);
    expect(loaded?.genericDescription).toBe(payload.genericDescription);
    expect(loaded).not.toHaveProperty("injected");
  });
});

describe("draft autosave action (onda 319B)", () => {
  it("conteúdo presente salva", () => {
    expect(
      resolveDraftAutosaveAction({ meaningful: true, hadMeaningful: false }),
    ).toBe("save");
    expect(
      resolveDraftAutosaveAction({ meaningful: true, hadMeaningful: true }),
    ).toBe("save");
  });

  it("apagar tudo depois de ter conteúdo limpa o rascunho guardado", () => {
    expect(
      resolveDraftAutosaveAction({ meaningful: false, hadMeaningful: true }),
    ).toBe("clear");
  });

  it("composer que abre vazio preserva o rascunho para restauração", () => {
    expect(
      resolveDraftAutosaveAction({ meaningful: false, hadMeaningful: false }),
    ).toBe("none");
  });
});
