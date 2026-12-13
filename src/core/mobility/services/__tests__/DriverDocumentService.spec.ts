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
  },
}));

const PROFILE_ID = "123e4567-e89b-42d3-a456-426614174000";

function jpegFile(name: string): File {
  const bytes = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0xff, 0xd9,
  ]);
  return new File([bytes], name, { type: "image/jpeg" });
}

function textFile(name: string): File {
  return new File(["not an image"], name, { type: "image/jpeg" });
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

describe("DriverDocumentService", () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
    mockedCreateVerification.mockReset();
  });

  it("sobe CNH e CRLV pelo broker e abre a verificacao document com a CNH", async () => {
    mockedInvoke
      .mockResolvedValueOnce(invokeOk("cnh"))
      .mockResolvedValueOnce(invokeOk("crlv"));
    mockedCreateVerification.mockResolvedValue({
      id: "verification-1",
      profile_id: PROFILE_ID,
      verification_type: "document",
      status: "pending",
      submitted_at: "2026-12-12T00:00:00Z",
    });

    const result = await DriverDocumentService.submitDriverDocuments(
      PROFILE_ID,
      { cnhFile: jpegFile("cnh.jpg"), crlvFile: jpegFile("crlv.jpg") },
    );

    expect(mockedInvoke).toHaveBeenCalledTimes(2);
    for (const call of mockedInvoke.mock.calls) {
      expect(call[0]).toBe("driver-document-upload");
      const body = (call[1] as { body: FormData }).body;
      expect(body).toBeInstanceOf(FormData);
      expect(body.get("profileId")).toBe(PROFILE_ID);
      expect(body.get("file")).toBeInstanceOf(File);
    }
    expect(mockedInvoke.mock.calls[0][1]).toMatchObject({});
    expect(
      (mockedInvoke.mock.calls[0][1] as { body: FormData }).body.get("kind"),
    ).toBe("cnh");
    expect(
      (mockedInvoke.mock.calls[1][1] as { body: FormData }).body.get("kind"),
    ).toBe("crlv");

    expect(mockedCreateVerification).toHaveBeenCalledTimes(1);
    expect(mockedCreateVerification).toHaveBeenCalledWith({
      profile_id: PROFILE_ID,
      verification_type: "document",
      document_url: `storage://verification-documents/${PROFILE_ID}/cnh_abc-123.jpg`,
      document_type: "cnh",
      notes: `crlv: storage://verification-documents/${PROFILE_ID}/crlv_abc-123.jpg`,
    });
    expect(result.verification.status).toBe("pending");
  });

  it("recusa arquivo disfarçado antes de qualquer upload", async () => {
    await expect(
      DriverDocumentService.submitDriverDocuments(PROFILE_ID, {
        cnhFile: textFile("cnh.jpg"),
        crlvFile: jpegFile("crlv.jpg"),
      }),
    ).rejects.toThrow("JPG ou PNG");
    expect(mockedInvoke).not.toHaveBeenCalled();
    expect(mockedCreateVerification).not.toHaveBeenCalled();
  });

  it("recusa resposta do broker com referencia de outro perfil", async () => {
    mockedInvoke.mockResolvedValue({
      data: {
        document: {
          kind: "cnh",
          reference:
            "storage://verification-documents/999e4567-e89b-42d3-a456-426614174999/cnh_abc-123.jpg",
        },
      },
      error: null,
    } as never);

    await expect(
      DriverDocumentService.uploadDriverDocument(
        PROFILE_ID,
        "cnh",
        jpegFile("cnh.jpg"),
      ),
    ).rejects.toThrow("Resposta inválida");
    expect(mockedCreateVerification).not.toHaveBeenCalled();
  });

  it("propaga erro do broker sem abrir verificacao", async () => {
    mockedInvoke.mockResolvedValue({
      data: null,
      error: new Error("FunctionsHttpError"),
    } as never);

    await expect(
      DriverDocumentService.submitDriverDocuments(PROFILE_ID, {
        cnhFile: jpegFile("cnh.jpg"),
        crlvFile: jpegFile("crlv.jpg"),
      }),
    ).rejects.toThrow("Não foi possível enviar");
    expect(mockedCreateVerification).not.toHaveBeenCalled();
  });
});
