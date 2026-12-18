import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase";
import { VerificationService } from "@/core/verification/services/VerificationService";
import { DriverDocumentService } from "../DriverDocumentService";

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    functions: {
      invoke: vi.fn(),
    },
  },
}));

vi.mock("@/core/verification/services/VerificationService", () => ({
  VerificationService: {
    createVerificationRequest: vi.fn(),
    getVerification: vi.fn(),
  },
}));

const PROFILE_ID = "123e4567-e89b-42d3-a456-426614174000";
const OTHER_PROFILE_ID = "999e4567-e89b-42d3-a456-426614174999";

function jpegFile(name: string): File {
  const bytes = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0xff, 0xd9,
  ]);
  return new File([bytes], name, { type: "image/jpeg" });
}

const mockedInvoke = vi.mocked(supabase.functions.invoke);
const mockedCreateVerification = vi.mocked(
  VerificationService.createVerificationRequest,
);

function invokeOk(kind: "cnh" | "crlv") {
  return {
    data: {
      document: {
        kind,
        reference: `storage://verification-documents/${PROFILE_ID}/${kind}_abc-123.jpg`,
      },
    },
    error: null,
  } as never;
}

function verificationOk(overrides: Record<string, unknown> = {}) {
  return {
    id: "verification-1",
    profile_id: PROFILE_ID,
    verification_type: "document",
    status: "pending",
    submitted_at: "2026-12-18T00:00:00Z",
    ...overrides,
  } as never;
}

function submit() {
  return DriverDocumentService.submitDriverDocuments(PROFILE_ID, {
    cnhFile: jpegFile("cnh.jpg"),
    crlvFile: jpegFile("crlv.jpg"),
  });
}

describe("DriverDocumentService sucesso provado (onda 308B)", () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
    mockedCreateVerification.mockReset();
    mockedInvoke
      .mockResolvedValueOnce(invokeOk("cnh"))
      .mockResolvedValueOnce(invokeOk("crlv"));
  });

  it("verificacao pending do proprio perfil continua sucesso", async () => {
    mockedCreateVerification.mockResolvedValue(verificationOk());

    const result = await submit();

    expect(result.verification.id).toBe("verification-1");
    expect(result.verification.status).toBe("pending");
  });

  it("verificacao de outro perfil nao e reetiquetada como sucesso", async () => {
    mockedCreateVerification.mockResolvedValue(
      verificationOk({ profile_id: OTHER_PROFILE_ID }),
    );

    await expect(submit()).rejects.toThrow("Resposta inválida");
  });

  it("linha existente approved/rejected nao prova documento novo em analise", async () => {
    mockedCreateVerification.mockResolvedValue(
      verificationOk({ status: "approved" }),
    );
    await expect(submit()).rejects.toThrow("Resposta inválida");

    mockedInvoke
      .mockResolvedValueOnce(invokeOk("cnh"))
      .mockResolvedValueOnce(invokeOk("crlv"));
    mockedCreateVerification.mockResolvedValue(
      verificationOk({ status: "rejected" }),
    );
    await expect(submit()).rejects.toThrow("Resposta inválida");
  });

  it("resposta malformada (sem id, tipo errado, data invalida) nao e sucesso", async () => {
    for (const bad of [
      {},
      verificationOk({ id: "  " }),
      verificationOk({ verification_type: "email" }),
      verificationOk({ submitted_at: "nao-e-data" }),
      verificationOk({ status: "desconhecido" }),
    ]) {
      mockedInvoke
        .mockResolvedValueOnce(invokeOk("cnh"))
        .mockResolvedValueOnce(invokeOk("crlv"));
      mockedCreateVerification.mockResolvedValue(bad as never);
      await expect(submit()).rejects.toThrow("Resposta inválida");
    }
  });

  it("perfil em branco e recusado antes de qualquer upload", async () => {
    await expect(
      DriverDocumentService.submitDriverDocuments("  ", {
        cnhFile: jpegFile("cnh.jpg"),
        crlvFile: jpegFile("crlv.jpg"),
      }),
    ).rejects.toThrow("Perfil");
    expect(mockedInvoke).not.toHaveBeenCalled();
    expect(mockedCreateVerification).not.toHaveBeenCalled();
  });
});
