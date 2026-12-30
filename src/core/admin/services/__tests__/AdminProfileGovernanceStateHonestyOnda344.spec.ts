import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/core/profiles/utils/publicProfileUrl", () => ({
  buildPublicProfileUrl: (username: string) => `/u/${username}`,
}));

import { StatusBadge } from "../../identity/components/badges/StatusBadge";
import { buildIdentityRecord } from "../AdminProfileGovernancePresentation";
import {
  buildIdentityIssues,
  resolveProfileActive,
  resolveProfileSuspended,
  resolveProfileVerified,
  resolveProfileVisibility,
} from "../AdminProfileGovernanceUtils";

// Onda 344A: /admin/identidade afirmava "Publico"/"Ativo" por omissao
// (is_public/is_active !== false) e "Suspenso"/"Verificado" por
// Boolean("false"). Desconhecido nao e estado provado.
describe("governanca de identidade: estado desconhecido != afirmado", () => {
  it.each([undefined, null, "false", "true", 0, 1])(
    "visibilidade fora do contrato (%s) e desconhecida",
    (value) => {
      expect(resolveProfileVisibility({ is_public: value })).toBeNull();
    },
  );

  it("boolean provado atravessa nos quatro estados", () => {
    expect(resolveProfileVisibility({ is_public: true })).toBe(true);
    expect(resolveProfileVisibility({ is_public: false })).toBe(false);
    expect(resolveProfileActive({ is_active: false })).toBe(false);
    expect(resolveProfileSuspended({ is_suspended: true })).toBe(true);
    expect(resolveProfileVerified({ is_verified: true })).toBe(true);
  });

  it("string 'false' nao suspende nem verifica; ausente e desconhecido", () => {
    expect(resolveProfileSuspended({ is_suspended: "false" })).toBeNull();
    expect(resolveProfileVerified({ verified: "false" })).toBeNull();
    expect(resolveProfileActive({})).toBeNull();
    expect(resolveProfileSuspended({})).toBeNull();
  });

  it("issues publicas so com visibilidade provada; unverified so com false provado", () => {
    const base = { accountProfileCount: 1, hasNotificationSettings: true };
    expect(
      buildIdentityIssues({ profile: { username: null }, ...base }),
    ).toEqual([]);
    expect(
      buildIdentityIssues({
        profile: { is_public: true, username: null, is_verified: null },
        ...base,
      }),
    ).toEqual(["public_without_username"]);
    expect(
      buildIdentityIssues({
        profile: { is_public: true, username: "ana", is_verified: false },
        ...base,
      }),
    ).toEqual(["public_unverified"]);
    expect(
      buildIdentityIssues({
        profile: { is_suspended: "false", is_active: "false" },
        ...base,
      }),
    ).toEqual([]);
  });

  it("registro sem campos de estado nao inventa publico/ativo nem URL publica", () => {
    const record = buildIdentityRecord({
      profile: { id: "p1", user_id: "u1", username: "ana" },
      roles: [],
      accountProfileCount: 1,
      usernameHistoryCount: 0,
      memberCount: 0,
      linkedEntities: [],
      hasNotificationSettings: true,
    });
    expect(record.isPublic).toBeNull();
    expect(record.isActive).toBeNull();
    expect(record.isSuspended).toBeNull();
    expect(record.isVerified).toBeNull();
    expect(record.publicUrl).toBeNull();
    expect(record.issues).toEqual([]);
  });

  it("badge mostra desconhecido em vez de Publico/Ativo", () => {
    const html = renderToString(
      createElement(StatusBadge, {
        profile: {
          isPublic: null,
          isActive: null,
          isSuspended: null,
          isVerified: null,
        },
      }),
    );
    expect(html).toContain("Visibilidade desconhecida");
    expect(html).toContain("Estado desconhecido");
    expect(html).not.toContain("Publico");
  });

  it("badge preserva estados provados", () => {
    const html = renderToString(
      createElement(StatusBadge, {
        profile: {
          isPublic: false,
          isActive: true,
          isSuspended: false,
          isVerified: true,
        },
      }),
    );
    expect(html).toContain("Privado");
    expect(html).toContain("Verificado");
  });
});
