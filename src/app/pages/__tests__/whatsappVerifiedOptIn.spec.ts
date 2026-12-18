import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  resolveVerifiedWhatsapp,
  WHATSAPP_REVALIDATION_DAYS,
  type WhatsappOptInRecord,
} from "@/app/pages/nordeste/whatsappOptIn";

// Contrato: files/onda6-gastronomia-a/contrato-whatsapp-verified-opt-in.md (Onda 6)
// So numeros sinteticos. Nenhum numero real, nenhuma coleta.

const NOW = new Date("2026-12-17T12:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const isoDaysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS).toISOString();

const VALID: WhatsappOptInRecord = {
  placeId: 42,
  businessId: null,
  whatsappE164: "5571900000000", // sintetico
  status: "verified_opt_in",
  verifiedAt: isoDaysAgo(10),
  optInAt: isoDaysAgo(10),
  optInTextVersion: "v1",
  optInSource: "piloto-presencial",
  revokedAt: null,
  revokeReason: null,
};

describe("resolveVerifiedWhatsapp — fail-closed", () => {
  it("T1 verified_opt_in completo e fresco libera o numero", () => {
    expect(resolveVerifiedWhatsapp(VALID, 42, NOW)).toBe("5571900000000");
  });

  it.each(["unverified", "pending", "opted_out", "revoked"] as const)(
    "T2-T5 status %s nunca libera CTA",
    (status) => {
      expect(resolveVerifiedWhatsapp({ ...VALID, status }, 42, NOW)).toBeNull();
    },
  );

  it("T6 registro de outro lugar nao vaza", () => {
    expect(resolveVerifiedWhatsapp(VALID, 43, NOW)).toBeNull();
    expect(resolveVerifiedWhatsapp({ ...VALID, placeId: 43 }, 42, NOW)).toBeNull();
  });

  it.each([
    "557133334444", // fixo (sem 9)
    "71900000000", // sem codigo do pais no armazenado
    "+55 71 90000-0000", // formatado nao e E.164 armazenado
    "",
    "lixo",
  ])("T7 numero armazenado fora do padrao (%s) nao libera nem corrige", (whatsappE164) => {
    expect(resolveVerifiedWhatsapp({ ...VALID, whatsappE164 }, 42, NOW)).toBeNull();
  });

  it.each([
    { verifiedAt: null },
    { optInAt: null },
    { optInTextVersion: null },
    { verifiedAt: "nao-e-data" },
    { optInAt: new Date(NOW.getTime() + DAY_MS).toISOString() }, // futura
  ])("T8 prova de posse/consentimento incompleta nao libera: %o", (patch) => {
    expect(resolveVerifiedWhatsapp({ ...VALID, ...patch }, 42, NOW)).toBeNull();
  });

  it("T9 revokedAt preenchido vence status inconsistente", () => {
    expect(
      resolveVerifiedWhatsapp({ ...VALID, revokedAt: isoDaysAgo(1), revokeReason: "denuncia" }, 42, NOW),
    ).toBeNull();
  });

  it("T10 revalidacao: fronteira libera, vencida esconde o CTA", () => {
    const boundary = {
      ...VALID,
      verifiedAt: isoDaysAgo(WHATSAPP_REVALIDATION_DAYS),
      optInAt: isoDaysAgo(WHATSAPP_REVALIDATION_DAYS),
    };
    expect(resolveVerifiedWhatsapp(boundary, 42, NOW)).toBe("5571900000000");
    const expired = {
      ...VALID,
      verifiedAt: isoDaysAgo(WHATSAPP_REVALIDATION_DAYS + 1),
      optInAt: isoDaysAgo(WHATSAPP_REVALIDATION_DAYS + 1),
    };
    expect(resolveVerifiedWhatsapp(expired, 42, NOW)).toBeNull();
  });

  it("T11 sem registro (estado atual de todo o export) nao ha CTA", () => {
    expect(resolveVerifiedWhatsapp(null, 42, NOW)).toBeNull();
    expect(resolveVerifiedWhatsapp(undefined, 42, NOW)).toBeNull();
  });

  // T12 (integracao FOOD_PLACES) e T13 (arquitetura wa.me literal) dependem
  // de ligar o portao em foodCatalog.ts — decisao do dono, junto do piloto.
});

describe("T14 consumidor do envio sem sucesso falso de popup", () => {
  it("NordesteRestaurant envia via sendOrderMessage e nao marca whatsapp sem checar o popup", () => {
    const currentDir = resolve(fileURLToPath(import.meta.url), "..");
    const repoRoot = resolve(currentDir, "../../../..");
    const source = readFileSync(resolve(repoRoot, "src/app/pages/NordesteRestaurant.tsx"), "utf8");
    expect(source).toContain("sendOrderMessage({");
    // O defeito da Onda 6: window.open sem checar retorno + setDone("whatsapp").
    expect(source).not.toContain('setDone("whatsapp")');
  });
});
