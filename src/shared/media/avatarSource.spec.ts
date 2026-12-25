import { describe, expect, it } from "vitest";

import { resolveAvatarSource } from "./avatarSource";

const OWNER = "11111111-1111-4111-8111-111111111111";
const ASSET = "22222222-2222-4222-8222-222222222222";
const ORIGIN = "https://project.supabase.co";
const ref = (preset: string) =>
  `storage://media-assets/${OWNER}/${preset}/v1/${ASSET}.jpg`;
const resolved = (preset: string) =>
  `${ORIGIN}/storage/v1/object/public/media-assets/${OWNER}/${preset}/v1/${ASSET}.jpg`;

describe("resolveAvatarSource (SSOT avatar)", () => {
  it("resolve referência canônica user_avatar e logos de identidade", () => {
    expect(resolveAvatarSource(ref("user_avatar"), ORIGIN)).toBe(
      resolved("user_avatar"),
    );
    expect(resolveAvatarSource(ref("business_logo"), ORIGIN)).toBe(
      resolved("business_logo"),
    );
    expect(resolveAvatarSource(ref("professional_logo"), ORIGIN)).toBe(
      resolved("professional_logo"),
    );
  });

  it("aceita forma pré-resolvida só na origem configurada (idempotente)", () => {
    expect(resolveAvatarSource(resolved("user_avatar"), ORIGIN)).toBe(
      resolved("user_avatar"),
    );
    expect(
      resolveAvatarSource(
        resolved("user_avatar").replace(ORIGIN, "https://evil.example"),
        ORIGIN,
      ),
    ).toBeNull();
    expect(
      resolveAvatarSource(`${resolved("user_avatar")}?x=1`, ORIGIN),
    ).toBeNull();
  });

  it("externo arbitrário não renderiza", () => {
    for (const value of [
      "https://tracker.example/pixel.jpg",
      "http://cdn.example/avatar.png",
      "//evil.example/avatar.jpg",
      "data:image/png;base64,iVBORw0KGgo=",
      "blob:https://acheguese.com.br/1234",
      "javascript:alert(1)",
      "https://lh3.googleusercontent.com/a/photo.jpg",
    ]) {
      expect(resolveAvatarSource(value, ORIGIN)).toBeNull();
    }
  });

  it("referência de outro preset ou malformada não renderiza", () => {
    expect(resolveAvatarSource(ref("post_image"), ORIGIN)).toBeNull();
    expect(resolveAvatarSource(ref("business_banner"), ORIGIN)).toBeNull();
    expect(
      resolveAvatarSource(
        `storage://media-assets/${OWNER}/user_avatar/v1/${ASSET}.svg`,
        ORIGIN,
      ),
    ).toBeNull();
    expect(
      resolveAvatarSource(
        `storage://avatars/${OWNER}/user_avatar/v1/${ASSET}.jpg`,
        ORIGIN,
      ),
    ).toBeNull();
  });

  it("relativo de código passa; truque de separador não", () => {
    expect(resolveAvatarSource("/placeholder.svg", ORIGIN)).toBe(
      "/placeholder.svg",
    );
    expect(resolveAvatarSource("/\\evil.example/x.png", ORIGIN)).toBeNull();
    expect(resolveAvatarSource("/%2fevil.example/x.png", ORIGIN)).toBeNull();
  });

  it("vazio/nulo cai no fallback do consumidor", () => {
    expect(resolveAvatarSource(null, ORIGIN)).toBeNull();
    expect(resolveAvatarSource(undefined, ORIGIN)).toBeNull();
    expect(resolveAvatarSource("  ", ORIGIN)).toBeNull();
  });
});
