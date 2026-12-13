import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { requireOperationalAccount } from "../_shared/accountOperational.ts";
import {
  auditLog,
  extractBearerToken,
  getAllSecurityHeaders,
  getAuditInfo,
  getRequiredEnv,
  jsonResponse,
  rateLimitMiddleware,
  requireHttpMethod,
} from "../_shared/security.ts";
import { validateAndStripJpegMetadata } from "../_shared/jpegValidation.ts";

// Broker de upload dos documentos do motorista/motoboy (foto da CNH e do
// CRLV). O bucket `verification-documents` nao tem politicas de navegador
// (decisao G5): quem grava e esta function, com service_role, depois de
// provar que o perfil de motorista e do usuario autenticado e que o
// conteudo e foto real (magic bytes; JPEG passa pela limpeza de metadados
// que remove EXIF/GPS). O caminho devolvido segue o contrato canonico
// `storage://verification-documents/<profile_id>/<kind>_<id>.<ext>` que o
// agregado de verificacao e o portao de aprovacao de motorista leem.

const ALLOWED_METHODS = "POST, OPTIONS";
const VERIFICATION_DOCUMENTS_BUCKET = "verification-documents";
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const MAX_MULTIPART_OVERHEAD_BYTES = 256 * 1024;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DOCUMENT_KINDS = ["cnh", "crlv"] as const;
type DocumentKind = (typeof DOCUMENT_KINDS)[number];

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length > PNG_MAGIC.length &&
    PNG_MAGIC.every((byte, index) => bytes[index] === byte)
  );
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: getAllSecurityHeaders(ALLOWED_METHODS, req),
    });
  }

  const methodError = requireHttpMethod(req, ["POST"], ALLOWED_METHODS);
  if (methodError) return methodError;

  const limited = await rateLimitMiddleware(req, 20, 60_000);
  if (limited) return limited;

  const contentLength = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(contentLength) || contentLength <= 0) {
    return jsonResponse(
      { error: "Content-Length is required" },
      411,
      ALLOWED_METHODS,
      req,
    );
  }
  if (contentLength > MAX_DOCUMENT_BYTES + MAX_MULTIPART_OVERHEAD_BYTES) {
    return jsonResponse(
      { error: "Request body too large" },
      413,
      ALLOWED_METHODS,
      req,
    );
  }

  const supabaseUrl = getRequiredEnv("SUPABASE_URL");
  const serviceRoleKey = getRequiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const token = extractBearerToken(req);
  if (!token) {
    return jsonResponse({ error: "Unauthorized" }, 401, ALLOWED_METHODS, req);
  }
  const { data: authData, error: authError } =
    await supabaseAdmin.auth.getUser(token);
  if (authError || !authData.user) {
    return jsonResponse({ error: "Unauthorized" }, 401, ALLOWED_METHODS, req);
  }

  const accountOperationalError = await requireOperationalAccount(
    supabaseAdmin,
    authData.user.id,
    req,
    ALLOWED_METHODS,
  );
  if (accountOperationalError) return accountOperationalError;

  let objectPath: string | null = null;
  try {
    const form = await req.formData();
    const profileId = form.get("profileId");
    const kind = form.get("kind");
    const file = form.get("file");
    if (
      typeof profileId !== "string" ||
      !UUID_PATTERN.test(profileId) ||
      typeof kind !== "string" ||
      !(DOCUMENT_KINDS as readonly string[]).includes(kind) ||
      !(file instanceof File)
    ) {
      return jsonResponse(
        { error: "Invalid driver document request" },
        400,
        ALLOWED_METHODS,
        req,
      );
    }
    const documentKind = kind as DocumentKind;

    if (file.size <= 0 || file.size > MAX_DOCUMENT_BYTES) {
      return jsonResponse(
        { error: "Document photo must be between 1 byte and 5 MB" },
        413,
        ALLOWED_METHODS,
        req,
      );
    }

    // O perfil precisa ser do proprio usuario, estar ativo e ser um perfil
    // de motorista com dados operacionais (driver_data).
    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("id,user_id,is_active,is_suspended,suspended,profile_type")
      .eq("id", profileId)
      .eq("user_id", authData.user.id)
      .maybeSingle();
    if (
      profileError ||
      !profile ||
      profile.profile_type !== "driver" ||
      profile.is_active !== true ||
      profile.is_suspended === true ||
      profile.suspended === true
    ) {
      return jsonResponse(
        { error: "Active driver profile ownership required" },
        403,
        ALLOWED_METHODS,
        req,
      );
    }

    const { data: driverData, error: driverDataError } = await supabaseAdmin
      .from("driver_data")
      .select("profile_id")
      .eq("profile_id", profileId)
      .maybeSingle();
    if (driverDataError || !driverData) {
      return jsonResponse(
        { error: "Driver profile data required" },
        403,
        ALLOWED_METHODS,
        req,
      );
    }

    const rawBytes = new Uint8Array(await file.arrayBuffer());
    let bytes: Uint8Array;
    let mimeType: string;
    let extension: string;
    const validatedJpeg = validateAndStripJpegMetadata(rawBytes);
    if (validatedJpeg) {
      bytes = validatedJpeg.bytes;
      mimeType = "image/jpeg";
      extension = "jpg";
    } else if (isPng(rawBytes)) {
      bytes = rawBytes;
      mimeType = "image/png";
      extension = "png";
    } else {
      return jsonResponse(
        { error: "Only JPEG or PNG document photos are accepted" },
        415,
        ALLOWED_METHODS,
        req,
      );
    }
    if (file.type && file.type !== mimeType) {
      return jsonResponse(
        { error: "Declared file type does not match photo content" },
        415,
        ALLOWED_METHODS,
        req,
      );
    }

    objectPath = `${profileId}/${documentKind}_${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabaseAdmin.storage
      .from(VERIFICATION_DOCUMENTS_BUCKET)
      .upload(objectPath, bytes, {
        cacheControl: "0",
        contentType: mimeType,
        upsert: false,
      });
    if (uploadError) throw uploadError;

    const reference = `storage://${VERIFICATION_DOCUMENTS_BUCKET}/${objectPath}`;
    await auditLog({
      timestamp: new Date().toISOString(),
      userId: authData.user.id,
      action: "driver_document_uploaded",
      resource: VERIFICATION_DOCUMENTS_BUCKET,
      status: "success",
      details: {
        profileId,
        kind: documentKind,
        mimeType,
        byteSize: bytes.byteLength,
      },
      ...getAuditInfo(req),
    });

    return jsonResponse(
      {
        document: {
          reference,
          kind: documentKind,
          mimeType,
          byteSize: bytes.byteLength,
        },
      },
      201,
      ALLOWED_METHODS,
      req,
    );
  } catch (error) {
    if (objectPath) {
      await supabaseAdmin.storage
        .from(VERIFICATION_DOCUMENTS_BUCKET)
        .remove([objectPath]);
    }
    console.error("[driver-document-upload] upload failed", error);
    return jsonResponse(
      { error: "Unable to upload driver document" },
      500,
      ALLOWED_METHODS,
      req,
    );
  }
});
