import { describe, expect, it } from "vitest";
import {
  DRIVER_DOCUMENT_MAX_BYTES,
  buildDriverDocumentVerificationNotes,
  detectDriverDocumentImageFormat,
  isDriverDocumentReferenceForProfile,
  parseDriverDocumentVerificationNotes,
  validateDriverDocumentFile,
} from "@/core/mobility/utils/driverDocuments";

const JPEG_HEADER = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0, 0,
  0, 0,
]);
const PNG_HEADER = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0,
]);
const GIF_HEADER = new Uint8Array([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
]);

const PROFILE_ID = "123e4567-e89b-42d3-a456-426614174000";

describe("driverDocuments", () => {
  it("detecta o formato real pelos magic bytes", () => {
    expect(detectDriverDocumentImageFormat(JPEG_HEADER)).toBe("jpeg");
    expect(detectDriverDocumentImageFormat(PNG_HEADER)).toBe("png");
    expect(detectDriverDocumentImageFormat(GIF_HEADER)).toBeNull();
    expect(detectDriverDocumentImageFormat(new Uint8Array(0))).toBeNull();
  });

  it("aceita foto JPG e PNG dentro do teto do bucket", () => {
    expect(
      validateDriverDocumentFile({
        size: 1024,
        declaredType: "image/jpeg",
        header: JPEG_HEADER,
      }),
    ).toMatchObject({ ok: true, format: "jpeg", extension: "jpg" });
    expect(
      validateDriverDocumentFile({
        size: DRIVER_DOCUMENT_MAX_BYTES,
        declaredType: "image/png",
        header: PNG_HEADER,
      }),
    ).toMatchObject({ ok: true, format: "png", extension: "png" });
  });

  it("recusa arquivo vazio, acima de 5 MB e disfarçado", () => {
    expect(
      validateDriverDocumentFile({
        size: 0,
        declaredType: "image/jpeg",
        header: JPEG_HEADER,
      }).ok,
    ).toBe(false);
    expect(
      validateDriverDocumentFile({
        size: DRIVER_DOCUMENT_MAX_BYTES + 1,
        declaredType: "image/jpeg",
        header: JPEG_HEADER,
      }).ok,
    ).toBe(false);
    // GIF renomeado pra .jpg: magic bytes denunciam
    expect(
      validateDriverDocumentFile({
        size: 1024,
        declaredType: "image/jpeg",
        header: GIF_HEADER,
      }).ok,
    ).toBe(false);
    // PNG declarado como JPEG: tipo nao corresponde ao conteudo
    expect(
      validateDriverDocumentFile({
        size: 1024,
        declaredType: "image/jpeg",
        header: PNG_HEADER,
      }).ok,
    ).toBe(false);
  });

  it("confere a referencia canonica por perfil e tipo", () => {
    const cnhRef = `storage://verification-documents/${PROFILE_ID}/cnh_9b2f.jpg`;
    const crlvRef = `storage://verification-documents/${PROFILE_ID}/crlv_9b2f.png`;
    expect(isDriverDocumentReferenceForProfile(cnhRef, PROFILE_ID, "cnh")).toBe(
      true,
    );
    expect(
      isDriverDocumentReferenceForProfile(cnhRef, PROFILE_ID, "crlv"),
    ).toBe(false);
    expect(
      isDriverDocumentReferenceForProfile(
        crlvRef,
        "999e4567-e89b-42d3-a456-426614174999",
        "crlv",
      ),
    ).toBe(false);
    expect(
      isDriverDocumentReferenceForProfile(
        `https://evil.example/${PROFILE_ID}/cnh_9b2f.jpg`,
        PROFILE_ID,
        "cnh",
      ),
    ).toBe(false);
    expect(isDriverDocumentReferenceForProfile(null, PROFILE_ID, "cnh")).toBe(
      false,
    );
  });

  it("monta e le a referencia do CRLV nas notas da verificacao", () => {
    const crlvRef = `storage://verification-documents/${PROFILE_ID}/crlv_9b2f.png`;
    const notes = buildDriverDocumentVerificationNotes(crlvRef);
    expect(parseDriverDocumentVerificationNotes(notes).crlvReference).toBe(
      crlvRef,
    );
    expect(parseDriverDocumentVerificationNotes(null).crlvReference).toBeNull();
    expect(
      parseDriverDocumentVerificationNotes("texto livre").crlvReference,
    ).toBeNull();
  });
});
