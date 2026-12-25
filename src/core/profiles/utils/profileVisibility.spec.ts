import { describe, expect, it } from "vitest";

import {
  isEffectivelyPublicProfile,
  resolvePublicLocationVisibility,
  resolveSafeProfileAvatarUrl,
} from "./profileVisibility";

const OWNER = "11111111-1111-4111-8111-111111111111";
const ASSET = "22222222-2222-4222-8222-222222222222";

describe("profileVisibility (onda 279)", () => {
  it("is_public ausente é público efetivo, como na view do servidor", () => {
    expect(isEffectivelyPublicProfile(null)).toBe(true);
    expect(isEffectivelyPublicProfile(undefined)).toBe(true);
    expect(isEffectivelyPublicProfile(true)).toBe(true);
    expect(isEffectivelyPublicProfile(false)).toBe(false);
  });

  it("localização pública exige escolha explícita (fail-closed)", () => {
    expect(resolvePublicLocationVisibility(null)).toBe("hidden");
    expect(resolvePublicLocationVisibility(undefined)).toBe("hidden");
    expect(resolvePublicLocationVisibility("hidden")).toBe("hidden");
    expect(resolvePublicLocationVisibility("qualquer")).toBe("hidden");
    expect(resolvePublicLocationVisibility("city_only")).toBe("city_only");
    expect(resolvePublicLocationVisibility("district")).toBe("district");
  });

  it("avatar externo arbitrário não é carregado (sem tracking)", () => {
    expect(
      resolveSafeProfileAvatarUrl("https://tracker.example/pixel.jpg"),
    ).toBeUndefined();
    expect(resolveSafeProfileAvatarUrl("http://evil.example/a.png")).toBeUndefined();
    expect(resolveSafeProfileAvatarUrl("//evil.example/a.png")).toBeUndefined();
    expect(resolveSafeProfileAvatarUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBeUndefined();
    expect(resolveSafeProfileAvatarUrl(null)).toBeUndefined();
    expect(resolveSafeProfileAvatarUrl("")).toBeUndefined();
  });

  it("avatar canônico media-assets resolve para o storage do projeto", () => {
    const url = resolveSafeProfileAvatarUrl(
      `storage://media-assets/${OWNER}/user_avatar/v1/${ASSET}.jpg`,
    );
    expect(url).toContain(
      `/storage/v1/object/public/media-assets/${OWNER}/user_avatar/v1/${ASSET}.jpg`,
    );
    expect(
      resolveSafeProfileAvatarUrl(
        `storage://media-assets/${OWNER}/post_image/v1/${ASSET}.jpg`,
      ),
    ).toBeUndefined();
  });
});
