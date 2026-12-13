import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Onda 14: tetos de upload fora do media-assets. A auditoria achou:
// 1. MediaService.uploadPrivateFile tratava maxSizeBytes como OPCIONAL —
//    sem teto explicito, nenhum teto: o unico caller runtime passava o
//    dele, mas a primitiva nascia aberta pra qualquer caller futuro.
//    Agora o teto padrao vale sempre e teto explicito invalido recusa.
// 2. Tres paginas liam o arquivo inteiro em memoria (readAsDataURL de
//    preview) ANTES de qualquer teto: achados/perdidos, banners e
//    classificados. As demais paginas ja checavam o tamanho antes da
//    leitura. Estas travas impedem regressao dos dois pontos.
const read = (path: string) => readFileSync(path, "utf8");

describe("uploads: teto sempre declarado (onda 14)", () => {
  it("uploadPrivateFile aplica o teto padrao quando o caller omite maxSizeBytes", () => {
    const source = read("src/core/media/services/MediaService.ts");
    const start = source.indexOf("async uploadPrivateFile");
    const end = source.indexOf("async removePrivateFiles", start);
    const body = source.slice(start, end);
    expect(body).toContain(
      "options.maxSizeBytes ?? MEDIA_UPLOAD_LIMITS.FILE_SIZE_BYTES",
    );
    expect(body).toContain("INVALID_FILE_SIZE_LIMIT");
    expect(body).toContain("this.assertMaxFileSize(");
    expect(body).not.toContain("options.maxSizeBytes !== undefined");
  });

  it("preview de achados/perdidos checa o teto do preset antes de ler o arquivo", () => {
    const source = read(
      "src/core/community-lost-found/pages/NovoAchadoPerdidoPage.tsx",
    );
    const check = source.indexOf(
      "MEDIA_PRESET_CLIENT_CONFIG.post_image.maxSourceBytes",
    );
    const readAt = source.indexOf("reader.readAsDataURL(file)");
    expect(check).toBeGreaterThan(-1);
    expect(readAt).toBeGreaterThan(check);
    expect(source).toContain("file.size > maxBytes");
  });

  it("preview de banners checa o teto do preset antes de ler o arquivo", () => {
    const source = read("src/modules/admin/pages/BannersPage.tsx");
    const check = source.indexOf(
      "MEDIA_PRESET_CLIENT_CONFIG.site_banner.maxSourceBytes",
    );
    const readAt = source.indexOf("reader.readAsDataURL(file)");
    expect(check).toBeGreaterThan(-1);
    expect(readAt).toBeGreaterThan(check);
    expect(source).toContain("file.size > maxBytes");
  });

  it("preview de classificados filtra pelo teto antes de ler os arquivos", () => {
    const source = read(
      "src/modules/classifieds/pages/NovoClassificadoPage.tsx",
    );
    const check = source.indexOf("CLASSIFIED_UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES");
    const readAt = source.indexOf("reader.readAsDataURL(file)");
    expect(check).toBeGreaterThan(-1);
    expect(readAt).toBeGreaterThan(check);
    expect(source).toContain("file.size <= CLASSIFIED_UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES");
  });
});
