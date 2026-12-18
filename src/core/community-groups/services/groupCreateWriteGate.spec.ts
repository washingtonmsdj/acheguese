import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 23 — portão de escrita da criação de grupo (CommunityGroupsService).
//
// A auditoria: createGroup era a fronteira exportada do módulo e
// gravava o input cru — nome vazio/gigante, descrição gigante,
// categoria inventada (órfã: nenhum filtro casa), políticas fora dos
// CHECKs do banco (erro cru) e location_id malformado (erro 22P02).
// O contrato é o que o sistema já declara: formulário (nome ≤60
// obrigatório, descrição ≤300), taxonomia GROUP_CATEGORIES (+ o caso
// "vizinhanca" do próprio serviço), CHECKs de governança de
// 20260502090000 e location_id UUID de 20260429000000.

const insertCalls: Array<{ table: string; payload: unknown }> = [];

const fakeGroup = {
  id: "33333333-3333-4333-8333-333333333333",
  name: "Avisos da Santa Cruz",
  description: "Comunicados do bairro",
  category: "avisos",
  members_count: 1,
  created_at: "2026-01-01T00:00:00Z",
  created_by: "profile-1",
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => ({
      insert: (payload: unknown) => {
        insertCalls.push({ table, payload });
        return {
          select: () => ({
            single: () =>
              Promise.resolve({ data: fakeGroup, error: null }),
          }),
        };
      },
    }),
    rpc: vi.fn(),
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: vi.fn(async () => ({ id: "profile-1" })),
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: vi.fn(),
}));

import {
  GROUP_DESCRIPTION_MAX_LENGTH,
  GROUP_JOIN_POLICIES,
  GROUP_MEDIA_POLICIES,
  GROUP_MEMBER_VISIBILITIES,
  GROUP_NAME_MAX_LENGTH,
  GROUP_POSTING_POLICIES,
  assertValidGroupLocationId,
  assertValidGroupName,
  sanitizeGroupCategory,
  sanitizeGroupDescription,
  sanitizeGroupJoinPolicy,
  sanitizeGroupMediaPolicy,
  sanitizeGroupMemberVisibility,
  sanitizeGroupPostingPolicy,
  sanitizeGroupRules,
} from "../groupCreateWriteGate";
import { CommunityGroupsService } from "./CommunityGroupsService";
import { GROUP_CATEGORIES } from "@/shared/constants/groupTaxonomy";

const LOCATION_ID = "22222222-2222-4222-8222-222222222222";

describe("groupCreateWriteGate — puros", () => {
  it("tetos são os do formulário (nome 60, descrição 300)", () => {
    expect(GROUP_NAME_MAX_LENGTH).toBe(60);
    expect(GROUP_DESCRIPTION_MAX_LENGTH).toBe(300);
    const dialog = readFileSync(
      "src/shared/components/grupos/CreateGroupDialog.tsx",
      "utf8",
    );
    expect(dialog).toContain("maxLength={60}");
    expect(dialog).toContain("maxLength={300}");
  });

  it("políticas são exatamente os CHECKs de governança do banco", () => {
    const migration = readFileSync(
      "supabase/migrations/20260502090000_expand_group_governance.sql",
      "utf8",
    );
    expect(migration).toContain(
      "CHECK (join_policy IN ('open', 'approval', 'invite'))",
    );
    expect(migration).toContain(
      "CHECK (posting_policy IN ('members', 'admins', 'moderators'))",
    );
    expect(migration).toContain(
      "CHECK (member_visibility IN ('public', 'members', 'members_count_public', 'hidden'))",
    );
    expect(migration).toContain(
      "CHECK (media_policy IN ('auto_preview', 'manual_download', 'text_only'))",
    );
    expect(GROUP_JOIN_POLICIES).toEqual(["open", "approval", "invite"]);
    expect(GROUP_POSTING_POLICIES).toEqual(["members", "admins", "moderators"]);
    expect(GROUP_MEMBER_VISIBILITIES).toEqual([
      "public",
      "members",
      "members_count_public",
      "hidden",
    ]);
    expect(GROUP_MEDIA_POLICIES).toEqual([
      "auto_preview",
      "manual_download",
      "text_only",
    ]);
  });

  it("nome: apara e julga 1–60", () => {
    expect(assertValidGroupName("  Avisos da Santa Cruz  ")).toBe(
      "Avisos da Santa Cruz",
    );
    expect(() => assertValidGroupName("   ")).toThrow();
    expect(() => assertValidGroupName("")).toThrow();
    expect(() => assertValidGroupName("x".repeat(61))).toThrow();
    expect(() => assertValidGroupName(42)).toThrow();
    expect(() => assertValidGroupName(undefined)).toThrow();
  });

  it("descrição: opcional, apara, ≤300; vazia vira null (coluna anulável)", () => {
    expect(sanitizeGroupDescription(undefined)).toBeNull();
    expect(sanitizeGroupDescription(null)).toBeNull();
    expect(sanitizeGroupDescription("   ")).toBeNull();
    expect(sanitizeGroupDescription("  Comunicados  ")).toBe("Comunicados");
    expect(() => sanitizeGroupDescription("x".repeat(301))).toThrow();
    expect(() => sanitizeGroupDescription(42)).toThrow();
  });

  it("categoria: conjunto da taxonomia + vizinhanca; ausente volta undefined", () => {
    for (const category of GROUP_CATEGORIES) {
      expect(sanitizeGroupCategory(category.id)).toBe(category.id);
    }
    expect(sanitizeGroupCategory("vizinhanca")).toBe("vizinhanca");
    expect(sanitizeGroupCategory(undefined)).toBeUndefined();
    expect(sanitizeGroupCategory("")).toBeUndefined();
    expect(() => sanitizeGroupCategory("categoria-inventada")).toThrow();
    expect(() => sanitizeGroupCategory(42)).toThrow();
  });

  it("location_id: só UUID (a coluna é UUID com FK pra locations)", () => {
    expect(assertValidGroupLocationId(LOCATION_ID)).toBe(LOCATION_ID);
    expect(() => assertValidGroupLocationId("nao-e-uuid")).toThrow();
    expect(() => assertValidGroupLocationId("")).toThrow();
    expect(() => assertValidGroupLocationId(undefined)).toThrow();
  });

  it("políticas: padrão do serviço quando ausente; fora do CHECK recusa", () => {
    expect(sanitizeGroupJoinPolicy(undefined, false)).toBe("open");
    expect(sanitizeGroupJoinPolicy(undefined, true)).toBe("approval");
    expect(sanitizeGroupJoinPolicy("invite", false)).toBe("invite");
    expect(() => sanitizeGroupJoinPolicy("qualquer", false)).toThrow();
    expect(sanitizeGroupPostingPolicy(undefined)).toBe("members");
    expect(sanitizeGroupPostingPolicy("admins")).toBe("admins");
    expect(() => sanitizeGroupPostingPolicy("todos")).toThrow();
    expect(sanitizeGroupMemberVisibility(undefined)).toBe(
      "members_count_public",
    );
    expect(sanitizeGroupMemberVisibility("hidden")).toBe("hidden");
    expect(() => sanitizeGroupMemberVisibility("ninguem")).toThrow();
    expect(sanitizeGroupMediaPolicy(undefined)).toBe("manual_download");
    expect(sanitizeGroupMediaPolicy("text_only")).toBe("text_only");
    expect(() => sanitizeGroupMediaPolicy("livre")).toThrow();
  });

  it("regras: só tipo julgado (sem teto declarado); apara, sem vazias, junta com \\n", () => {
    expect(sanitizeGroupRules(undefined)).toBeNull();
    expect(sanitizeGroupRules([])).toBeNull();
    expect(sanitizeGroupRules(["  ", ""])).toBeNull();
    expect(sanitizeGroupRules([" Respeite todos ", "", "Sem spam"])).toBe(
      "Respeite todos\nSem spam",
    );
    expect(() => sanitizeGroupRules("texto solto")).toThrow();
    expect(() => sanitizeGroupRules([42])).toThrow();
  });
});

describe("CommunityGroupsService.createGroup — escrita julgada antes do insert", () => {
  beforeEach(() => {
    insertCalls.length = 0;
  });

  it("grupo válido grava os valores saneados e os padrões declarados", async () => {
    const created = await CommunityGroupsService.createGroup({
      name: "  Avisos da Santa Cruz  ",
      description: "  Comunicados do bairro  ",
      category: "avisos",
      is_private: false,
      location_id: LOCATION_ID,
      rules: [" Respeite todos ", "", "Sem spam"],
    });
    expect(created).not.toBeNull();
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0].table).toBe("groups");
    expect(insertCalls[0].payload).toMatchObject({
      name: "Avisos da Santa Cruz",
      description: "Comunicados do bairro",
      category: "avisos",
      is_private: false,
      visibility: "public",
      join_policy: "open",
      posting_policy: "members",
      member_visibility: "members_count_public",
      media_policy: "manual_download",
      rules: "Respeite todos\nSem spam",
      type: "interest",
      location_id: LOCATION_ID,
      created_by: "profile-1",
    });
  });

  it("mínimo: sem categoria deriva community/geral; descrição vazia vira null", async () => {
    const created = await CommunityGroupsService.createGroup({
      name: "Grupo do bairro",
      description: "",
      location_id: LOCATION_ID,
    });
    expect(created).not.toBeNull();
    expect(insertCalls[0].payload).toMatchObject({
      category: "geral",
      type: "community",
      description: null,
      rules: null,
    });
  });

  it("privado sem join_policy deriva approval/private; vizinhanca deriva neighborhood", async () => {
    await CommunityGroupsService.createGroup({
      name: "Condomínio Bloco B",
      description: "Avisos internos",
      is_private: true,
      location_id: LOCATION_ID,
    });
    expect(insertCalls[0].payload).toMatchObject({
      visibility: "private",
      join_policy: "approval",
    });

    insertCalls.length = 0;
    await CommunityGroupsService.createGroup({
      name: "Vizinhança da Rua A",
      description: "Vizinhos da rua",
      category: "vizinhanca",
      location_id: LOCATION_ID,
    });
    expect(insertCalls[0].payload).toMatchObject({
      category: "vizinhanca",
      type: "neighborhood",
    });
  });

  it("grupo sujo NÃO grava (nome, descrição, categoria, políticas, regras, território)", async () => {
    const base = {
      name: "Grupo válido",
      description: "Descrição válida",
      location_id: LOCATION_ID,
    };
    for (const patch of [
      { name: "   " },
      { name: "x".repeat(61) },
      { name: 42 },
      { description: "x".repeat(301) },
      { description: 42 },
      { category: "categoria-inventada" },
      { join_policy: "qualquer" },
      { posting_policy: "todos" },
      { member_visibility: "ninguem" },
      { media_policy: "livre" },
      { rules: "texto solto" },
      { rules: [42] },
      { location_id: "nao-e-uuid" },
      { location_id: "" },
    ]) {
      // Onda 324B: a recusa do portão propaga (não vira null genérico).
      await expect(
        CommunityGroupsService.createGroup({
          ...base,
          ...patch,
        } as never),
      ).rejects.toThrow();
    }
    expect(insertCalls).toHaveLength(0);
  });
});

describe("fiação — o serviço julga pelos puros", () => {
  const serviceSource = readFileSync(
    "src/core/community-groups/services/CommunityGroupsService.ts",
    "utf8",
  );

  it("createGroup passa pelo portão antes do insert", () => {
    expect(serviceSource).toContain("assertValidGroupName");
    expect(serviceSource).toContain("sanitizeGroupDescription");
    expect(serviceSource).toContain("sanitizeGroupCategory");
    expect(serviceSource).toContain("assertValidGroupLocationId");
    expect(serviceSource).toContain("sanitizeGroupJoinPolicy");
    expect(serviceSource).toContain("sanitizeGroupRules");
  });
});
