import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const brokerPath = "supabase/functions/driver-document-upload/index.ts";
const form = read(
  "src/modules/mobility/components/driver/DriverRegistrationForm.tsx",
);
const hook = read("src/modules/mobility/hooks/useDriverCreateMultiProfile.ts");
const service = read("src/core/mobility/services/DriverDocumentService.ts");

describe("driver document upload (motoboy onda 4)", () => {
  it("broker existe e grava com service_role no bucket reservado", () => {
    expect(existsSync(resolve(root, brokerPath))).toBe(true);
    const broker = read(brokerPath);
    expect(broker).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(broker).toContain('"verification-documents"');
    expect(broker).toContain(".upload(objectPath, bytes");
    expect(broker).toContain("storage://${VERIFICATION_DOCUMENTS_BUCKET}/${objectPath}");
    // Dono real do perfil de motorista antes de gravar
    expect(broker).toContain('.eq("user_id", authData.user.id)');
    expect(broker).toContain('profile_type !== "driver"');
    expect(broker).toContain('.from("driver_data")');
    // Conteudo real: JPEG com metadados removidos ou PNG por magic bytes
    expect(broker).toContain("validateAndStripJpegMetadata");
    expect(broker).toContain("isPng(rawBytes)");
    expect(broker).toContain("MAX_DOCUMENT_BYTES = 5 * 1024 * 1024");
  });

  it("nenhuma migration nova abre politica de navegador pro bucket (G5)", () => {
    const baseline =
      "20260830054127_lock_dormant_verification_documents_bucket.sql";
    const offenders = readdirSync(resolve(root, "supabase/migrations"))
      .filter((name) => name.endsWith(".sql") && name > baseline)
      .filter((name) => {
        const sql = read(`supabase/migrations/${name}`);
        return /CREATE\s+POLICY[\s\S]{0,900}?ON\s+storage\.objects/i.test(sql) &&
          /verification-documents/i.test(sql);
      });
    expect(offenders).toEqual([]);
    // E o cliente nao chama o metodo historico de upload direto
    expect(service).not.toContain("uploadVerificationDocument");
    expect(form).not.toContain("uploadVerificationDocument");
  });

  it("formulario coleta foto da CNH e do CRLV, obrigatorias", () => {
    expect(form).toContain("DRIVER_DOCUMENT_LABELS");
    expect(form).toContain('type="file"');
    expect(form).toContain('accept="image/jpeg,image/png"');
    expect(form).toContain("validateDriverDocumentFile");
    expect(form).toContain("cnhFile: cnh");
    expect(form).toContain("crlvFile: crlv");
    const util = read("src/core/mobility/utils/driverDocuments.ts");
    expect(util).toContain('"Foto da CNH"');
    expect(util).toContain('"Foto do CRLV (documento do veículo)"');
  });

  it("servico sobe pelo broker e abre a verificacao document canonica", () => {
    expect(service).toContain('"driver-document-upload"');
    expect(service).toContain("createVerificationRequest");
    expect(service).toContain('verification_type: "document"');
    expect(service).toContain("document_url: cnhReference");
    expect(service).toContain('document_type: "cnh"');
    expect(service).toContain(
      "buildDriverDocumentVerificationNotes(crlvReference)",
    );
    expect(service).toContain("isDriverDocumentReferenceForProfile");
  });

  it("cadastro so conclui depois do envio dos documentos", () => {
    expect(hook).toContain("DriverDocumentService.submitDriverDocuments");
    expect(hook).toContain("Perfil criado, mas o envio dos documentos falhou");
    // Documentos entram depois da criacao do perfil (precisam do profile_id)
    expect(hook.indexOf("submitDriverDocuments")).toBeGreaterThan(
      hook.indexOf("MobilityRpcService.createDriverProfile"),
    );
  });
});
