import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// Onda 24 — portão de escrita do vínculo de entidade com a comunidade
// (CommunityEntityLinkService.requestCommunityLink, puros).
//
// A auditoria: o serviço era a fronteira exportada e só julgava a
// elegibilidade — a forma ia crua: ids malformados eram disparados
// contra os serviços de elegibilidade de seis domínios e morriam no
// 22P02 dentro deles (recusa com motivo errado), entity_type fora do
// conjunto só morria no CHECK do banco e metadata não-objeto idem. O
// contrato é o que o sistema já declara: colunas UUID, CHECK de
// entity_type e CHECK jsonb_typeof(metadata)='object', todos de
// 20260708224334 e idênticos às constantes do módulo (types.ts).

import {
  assertValidEntityLinkCommunityId,
  assertValidEntityLinkCreatorProfileId,
  assertValidEntityLinkEntityId,
  sanitizeCommunityEntityLinkRequestInput,
  sanitizeEntityLinkEntityType,
  sanitizeEntityLinkMetadata,
} from "./entityLinkWriteGate";
import { COMMUNITY_ENTITY_TYPES } from "@/core/community-experience/types";
import type { CommunityEntityLinkRequestInput } from "@/core/community-experience/types";

const COMMUNITY_ID = "11111111-1111-4111-8111-111111111111";
const ENTITY_ID = "22222222-2222-4222-8222-222222222222";
const PROFILE_ID = "33333333-3333-4333-8333-333333333333";

describe("entityLinkWriteGate — puros", () => {
  it("ids precisam ser UUID (community_id/entity_id/created_by são colunas UUID)", () => {
    expect(assertValidEntityLinkCommunityId(COMMUNITY_ID)).toBe(COMMUNITY_ID);
    expect(assertValidEntityLinkEntityId(ENTITY_ID)).toBe(ENTITY_ID);
    expect(assertValidEntityLinkCreatorProfileId(PROFILE_ID)).toBe(PROFILE_ID);
    for (const dirty of ["id-1", "", "not-a-uuid", null, undefined]) {
      expect(() => assertValidEntityLinkCommunityId(dirty)).toThrow(
        "Comunidade do vínculo inválida.",
      );
      expect(() => assertValidEntityLinkEntityId(dirty)).toThrow(
        "Entidade do vínculo inválida.",
      );
      expect(() => assertValidEntityLinkCreatorProfileId(dirty)).toThrow(
        "Perfil autor do vínculo inválido.",
      );
    }
  });

  it("entity_type é exatamente o conjunto fechado do módulo e do CHECK do banco", () => {
    const migration = readFileSync(
      "supabase/migrations/20260708224334_create_community_entity_links_ssot.sql",
      "utf8",
    );
    expect(migration).toContain(
      "CHECK (entity_type IN ('business', 'event', 'classified', 'professional', 'post', 'tourist_point'))",
    );
    expect(COMMUNITY_ENTITY_TYPES).toEqual([
      "business",
      "event",
      "classified",
      "professional",
      "post",
      "tourist_point",
    ]);
    for (const type of COMMUNITY_ENTITY_TYPES) {
      expect(sanitizeEntityLinkEntityType(type)).toBe(type);
    }
    for (const dirty of ["group", "BUSINESS", "", null, undefined]) {
      expect(() => sanitizeEntityLinkEntityType(dirty)).toThrow(
        "Tipo de entidade do vínculo inválido.",
      );
    }
  });

  it("contrato do banco: colunas UUID e metadata objeto (20260708224334)", () => {
    const migration = readFileSync(
      "supabase/migrations/20260708224334_create_community_entity_links_ssot.sql",
      "utf8",
    );
    expect(migration).toContain(
      "community_id UUID NOT NULL REFERENCES public.territory_communities(id)",
    );
    expect(migration).toContain("entity_id UUID NOT NULL");
    expect(migration).toContain(
      "created_by_profile_id UUID REFERENCES public.profiles(id)",
    );
    expect(migration).toContain("CHECK (jsonb_typeof(metadata) = 'object')");
  });

  it("metadata: ausente/null vira ausência; objeto passa; lista/texto/número quebram", () => {
    expect(sanitizeEntityLinkMetadata(undefined)).toBeUndefined();
    expect(sanitizeEntityLinkMetadata(null)).toBeUndefined();
    expect(sanitizeEntityLinkMetadata({})).toEqual({});
    expect(sanitizeEntityLinkMetadata({ source: "app" })).toEqual({
      source: "app",
    });
    for (const dirty of [[], ["a"], "texto", 42, true]) {
      expect(() => sanitizeEntityLinkMetadata(dirty)).toThrow(
        "Metadados do vínculo inválidos.",
      );
    }
  });

  it("sanitize devolve objeto limpo só com os campos julgados (chave extra não atravessa)", () => {
    const dirty = {
      communityId: COMMUNITY_ID,
      entityType: "business",
      entityId: ENTITY_ID,
      createdByProfileId: PROFILE_ID,
      status: "active",
      link_type: "official",
      priority: 99,
    } as unknown as CommunityEntityLinkRequestInput;
    expect(sanitizeCommunityEntityLinkRequestInput(dirty)).toEqual({
      communityId: COMMUNITY_ID,
      entityType: "business",
      entityId: ENTITY_ID,
      createdByProfileId: PROFILE_ID,
    });
  });

  it("sanitize preserva metadata válido e descarta metadata null como ausência", () => {
    const base = {
      communityId: COMMUNITY_ID,
      entityType: "event" as const,
      entityId: ENTITY_ID,
      createdByProfileId: PROFILE_ID,
    };
    expect(
      sanitizeCommunityEntityLinkRequestInput({
        ...base,
        metadata: { origin: "profile" },
      }),
    ).toEqual({ ...base, metadata: { origin: "profile" } });
    expect(
      sanitizeCommunityEntityLinkRequestInput({
        ...base,
        metadata: null as unknown as Record<string, unknown>,
      }),
    ).toEqual(base);
  });
});
