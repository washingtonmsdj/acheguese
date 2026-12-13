import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 22 — portão de escrita das interações de grupo
// (SocialGroupInteractionsService).
//
// A auditoria: sendGroupMessage gravava conteúdo/tipo/mídia crus (só
// updateGroupMessage julgava vazio e reportGroupMessage só o piso de
// 3 do motivo). O contrato é o do banco vigente: trigger de hardening
// 20260713090000 (conteúdo aparado 1–4000, "system" só do servidor,
// imagem https + MIME de imagem, áudio https + MIME de áudio +
// duração 1–600, metadata objeto; denúncia motivo 3–120 e detalhes
// ≤2000) e a CHECK de criação das denúncias (motivo aparado ≥3).

const insertCalls: Array<{ table: string; payload: unknown }> = [];
const updateCalls: Array<{ table: string; payload: unknown }> = [];

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      builder.insert = (payload: unknown) => {
        insertCalls.push({ table, payload });
        return builder;
      };
      builder.update = (payload: unknown) => {
        updateCalls.push({ table, payload });
        return builder;
      };
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.single = () =>
        Promise.resolve({
          data: { id: "m1", group_id: "g1", content: "Oi", created_at: "2026-01-01T00:00:00Z" },
          error: null,
        });
      builder.maybeSingle = () =>
        Promise.resolve({ data: { id: "m1", group_id: "g1" }, error: null });
      return builder;
    },
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: vi.fn(async () => ({ id: "p1" })),
  },
}));

import {
  GROUP_MESSAGE_CONTENT_MAX_LENGTH,
  GROUP_REPORT_DETAILS_MAX_LENGTH,
  GROUP_REPORT_REASON_MAX_LENGTH,
  GROUP_REPORT_REASON_MIN_LENGTH,
  assertValidGroupMessageContent,
  assertValidGroupMessageType,
  assertValidGroupReportReason,
  sanitizeGroupMessageMedia,
  sanitizeGroupReportDetails,
} from "@/core/social/groupMessageWriteGate";
import { SocialGroupInteractionsService } from "@/core/social/services/SocialGroupInteractionsService";

describe("groupMessageWriteGate — puros", () => {
  it("constantes são os números do trigger/CHECK vigentes", () => {
    expect(GROUP_MESSAGE_CONTENT_MAX_LENGTH).toBe(4000);
    expect(GROUP_REPORT_REASON_MIN_LENGTH).toBe(3);
    expect(GROUP_REPORT_REASON_MAX_LENGTH).toBe(120);
    expect(GROUP_REPORT_DETAILS_MAX_LENGTH).toBe(2000);
    const hardening = readFileSync(
      "supabase/migrations/20260713090000_harden_community_social_runtime.sql",
      "utf8",
    );
    expect(hardening).toContain("char_length(NEW.content) > 4000");
    expect(hardening).toContain("char_length(NEW.reason) > 120");
  });

  it("conteúdo: apara e julga 1–4000", () => {
    expect(assertValidGroupMessageContent("  Oi pessoal  ")).toBe("Oi pessoal");
    expect(assertValidGroupMessageContent("x".repeat(4000))).toHaveLength(4000);
    expect(() => assertValidGroupMessageContent("   ")).toThrow();
    expect(() => assertValidGroupMessageContent("x".repeat(4001))).toThrow();
    expect(() => assertValidGroupMessageContent(42)).toThrow();
  });

  it("tipo: system é só do servidor; fora do conjunto recusa", () => {
    expect(assertValidGroupMessageType(undefined)).toBeUndefined();
    expect(assertValidGroupMessageType("text")).toBe("text");
    expect(assertValidGroupMessageType("image")).toBe("image");
    expect(() => assertValidGroupMessageType("system")).toThrow();
    expect(() => assertValidGroupMessageType("video")).toThrow();
  });

  it("mídia: imagem e áudio exigem o par do trigger", () => {
    expect(
      sanitizeGroupMessageMedia(
        { mediaUrl: "https://x/y.jpg", mediaMimeType: "image/png" },
        "image",
      ),
    ).toEqual({ mediaUrl: "https://x/y.jpg", mediaMimeType: "image/png" });
    expect(() =>
      sanitizeGroupMessageMedia({ mediaUrl: "http://x/y.jpg", mediaMimeType: "image/png" }, "image"),
    ).toThrow();
    expect(() =>
      sanitizeGroupMessageMedia({ mediaUrl: "https://x/y.jpg" }, "image"),
    ).toThrow();
    expect(
      sanitizeGroupMessageMedia(
        { mediaUrl: "https://x/a.mp3", mediaMimeType: "audio/mpeg", audioDurationSeconds: 30 },
        "audio",
      ),
    ).toMatchObject({ audioDurationSeconds: 30 });
    expect(() =>
      sanitizeGroupMessageMedia(
        { mediaUrl: "https://x/a.mp3", mediaMimeType: "audio/mpeg", audioDurationSeconds: 601 },
        "audio",
      ),
    ).toThrow();
    expect(() =>
      sanitizeGroupMessageMedia(
        { mediaUrl: "https://x/a.mp3", mediaMimeType: "audio/mpeg" },
        "audio",
      ),
    ).toThrow();
    expect(() => sanitizeGroupMessageMedia({ metadata: [] as never }, "text")).toThrow();
  });

  it("denúncia: motivo 3–120 aparado; detalhes até 2000, branco vira ausência", () => {
    expect(assertValidGroupReportReason("  spam no grupo  ")).toBe("spam no grupo");
    expect(() => assertValidGroupReportReason("ab")).toThrow();
    expect(() => assertValidGroupReportReason("x".repeat(121))).toThrow();
    expect(sanitizeGroupReportDetails(undefined)).toBeNull();
    expect(sanitizeGroupReportDetails("   ")).toBeNull();
    expect(sanitizeGroupReportDetails("  detalhes  ")).toBe("detalhes");
    expect(() => sanitizeGroupReportDetails("x".repeat(2001))).toThrow();
  });
});

describe("SocialGroupInteractionsService — escrita julgada antes do banco", () => {
  beforeEach(() => {
    insertCalls.length = 0;
    updateCalls.length = 0;
  });

  it("mensagem de texto válida grava o conteúdo aparado", async () => {
    const result = await SocialGroupInteractionsService.sendGroupMessage({
      groupId: "g1",
      content: "  Oi pessoal  ",
    });
    expect(result.success).toBe(true);
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0].payload).toMatchObject({
      group_id: "g1",
      sender_profile_id: "p1",
      content: "Oi pessoal",
    });
  });

  it("mensagem suja NÃO grava (vazia, gigante, system, imagem sem par, áudio sem duração)", async () => {
    for (const data of [
      { groupId: "g1", content: "   " },
      { groupId: "g1", content: "x".repeat(4001) },
      { groupId: "", content: "Oi" },
      { groupId: "g1", content: "Oi", messageType: "system" as never },
      { groupId: "g1", content: "Oi", messageType: "image" as const },
      {
        groupId: "g1",
        content: "Oi",
        messageType: "audio" as const,
        mediaUrl: "https://x/a.mp3",
        mediaMimeType: "audio/mpeg",
      },
    ]) {
      const result = await SocialGroupInteractionsService.sendGroupMessage(data);
      expect(result.success).toBe(false);
    }
    expect(insertCalls).toHaveLength(0);
  });

  it("edição gigante NÃO grava; edição válida grava aparada", async () => {
    expect(
      (await SocialGroupInteractionsService.updateGroupMessage("m1", "x".repeat(4001))).success,
    ).toBe(false);
    expect(updateCalls).toHaveLength(0);
    expect(
      (await SocialGroupInteractionsService.updateGroupMessage("m1", "  editado  ")).success,
    ).toBe(true);
    expect(updateCalls[0].payload).toEqual({ content: "editado" });
  });

  it("denúncia: motivo gigante e detalhes gigantes NÃO gravam; válida grava saneada", async () => {
    expect(
      (await SocialGroupInteractionsService.reportGroupMessage("m1", "x".repeat(121))).success,
    ).toBe(false);
    expect(
      (
        await SocialGroupInteractionsService.reportGroupMessage(
          "m1",
          "spam no grupo",
          "x".repeat(2001),
        )
      ).success,
    ).toBe(false);
    expect(insertCalls).toHaveLength(0);

    const ok = await SocialGroupInteractionsService.reportGroupMessage(
      "m1",
      "  spam no grupo  ",
      "  vendendo toda hora  ",
    );
    expect(ok.success).toBe(true);
    expect(insertCalls[0].table).toBe("group_message_reports");
    expect(insertCalls[0].payload).toMatchObject({
      reason: "spam no grupo",
      details: "vendendo toda hora",
    });
  });

  it("papel inválido NÃO grava; status de denúncia inválido NÃO grava", async () => {
    expect(
      (
        await SocialGroupInteractionsService.updateGroupMemberRole(
          "g1",
          "p2",
          "owner" as never,
        )
      ).success,
    ).toBe(false);
    expect(
      (
        await SocialGroupInteractionsService.updateGroupMessageReportStatus(
          "r1",
          "pending" as never,
        )
      ).success,
    ).toBe(false);
    expect(updateCalls).toHaveLength(0);
  });
});

describe("fiação — o serviço julga pelos puros", () => {
  const serviceSource = readFileSync(
    "src/core/social/services/SocialGroupInteractionsService.ts",
    "utf8",
  );

  it("send/update/report passam pelo portão antes do insert/update", () => {
    expect(serviceSource).toContain("assertValidGroupMessageContent");
    expect(serviceSource).toContain("assertValidGroupMessageType");
    expect(serviceSource).toContain("sanitizeGroupMessageMedia");
    expect(serviceSource).toContain("assertValidGroupReportReason");
    expect(serviceSource).toContain("sanitizeGroupReportDetails");
    expect(serviceSource).toContain("assertValidGroupMemberRole");
  });

  it("a denúncia não usa mais o trim cru nem o piso solitário", () => {
    expect(serviceSource).not.toContain("reason.trim().length < 3");
    expect(serviceSource).not.toContain("details?.trim() || null");
  });
});
