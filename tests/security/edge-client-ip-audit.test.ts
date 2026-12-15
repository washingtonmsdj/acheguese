import { describe, expect, it } from "vitest";
import {
  getAuditInfo,
  getTrustedClientIp,
} from "../../supabase/functions/_shared/security.ts";

describe("Edge Function audit client IP normalization", () => {
  it("prefers a valid Cloudflare client IP", () => {
    const request = new Request("https://example.test", {
      headers: {
        "cf-connecting-ip": "203.0.113.42",
        "x-forwarded-for": "192.0.2.10, 198.51.100.20",
      },
    });

    expect(getTrustedClientIp(request)).toBe("203.0.113.42");
  });

  it("rejects a multi-address Cloudflare value instead of trusting x-real-ip", () => {
    // x-real-ip is client-writable without a documented gateway
    // overwrite guarantee; falling back to it would let the caller
    // pick its own rate-limit/audit identity.
    const request = new Request("https://example.test", {
      headers: {
        "cf-connecting-ip": "172.169.237.81,172.169.237.81, 99.82.175.77",
        "x-real-ip": "198.51.100.8",
      },
    });

    expect(getTrustedClientIp(request)).toBeNull();
  });

  it("never derives identity from x-forwarded-for alone", () => {
    // First entry is client text, last entry is the nearest proxy;
    // neither is the client without a declared trusted-hop count.
    const request = new Request("https://example.test", {
      headers: {
        "x-real-ip": "198.51.100.8",
        "x-forwarded-for": "203.0.113.10, 198.51.100.12",
      },
    });

    expect(getTrustedClientIp(request)).toBeNull();
  });

  it("accepts IPv6 and normalizes its casing", () => {
    const request = new Request("https://example.test", {
      headers: { "cf-connecting-ip": "2001:DB8::ABCD" },
    });

    expect(getTrustedClientIp(request)).toBe("2001:db8::abcd");
  });

  it("returns null rather than a non-IP placeholder for invalid input", () => {
    const request = new Request("https://example.test", {
      headers: {
        "cf-connecting-ip": "172.169.237.81, 99.82.175.77",
        "x-real-ip": "unknown",
        "x-forwarded-for": "not-an-ip, also-not-an-ip",
      },
    });

    expect(getTrustedClientIp(request)).toBeNull();
    expect(getAuditInfo(request).ip).toBeNull();
  });

  it("rejects out-of-range IPv4 octets", () => {
    const request = new Request("https://example.test", {
      headers: { "cf-connecting-ip": "300.1.2.3" },
    });

    expect(getTrustedClientIp(request)).toBeNull();
  });
});
