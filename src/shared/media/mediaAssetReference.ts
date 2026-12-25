import { PUBLIC_SUPABASE_CONFIG } from "@/shared/config/publicSupabase";
import { isValidUUID, UUID_REGEX } from "@/shared/utils/validation";

export const MEDIA_ASSET_BUCKET = "media-assets" as const;
export const MEDIA_ASSET_REFERENCE_PREFIX =
  `storage://${MEDIA_ASSET_BUCKET}/` as const;

// Segmentos de caminho são UUIDs canônicos: padrão derivado da fonte
// única (sem âncoras) e nil/max rejeitados em `parseMediaAssetReference`.
const UUID_PATTERN =
  UUID_REGEX.source.replace(/^\^/, "").replace(/\$$/, "");
const MEDIA_ASSET_PATH_PATTERN = new RegExp(
  `^(${UUID_PATTERN})/([a-z][a-z0-9_]{2,63})/v([1-9][0-9]*)/(${UUID_PATTERN})\\.jpg$`,
  "i",
);

export interface ParsedMediaAssetReference {
  readonly assetId: string;
  readonly ownerProfileId: string;
  readonly path: string;
  readonly preset: string;
  readonly presetVersion: number;
}

/**
 * Parses the storage reference format without coupling shared consumers to a
 * domain preset registry. Domain layers must validate the allowed preset.
 */
export function parseMediaAssetReference(
  value: string | null | undefined,
): ParsedMediaAssetReference | null {
  if (!value?.startsWith(MEDIA_ASSET_REFERENCE_PREFIX)) return null;

  const path = value.slice(MEDIA_ASSET_REFERENCE_PREFIX.length);
  const match = MEDIA_ASSET_PATH_PATTERN.exec(path);
  if (!match) return null;

  if (!isValidUUID(match[1]) || !isValidUUID(match[4])) return null;

  const presetVersion = Number(match[3]);
  if (!Number.isSafeInteger(presetVersion) || presetVersion < 1) return null;

  return {
    ownerProfileId: match[1].toLowerCase(),
    preset: match[2],
    presetVersion,
    assetId: match[4].toLowerCase(),
    path,
  };
}

export function normalizeMediaAssetReference(
  value: string | null | undefined,
  expectedPreset?: string | readonly string[],
  expectedPresetVersion?: number,
): string | undefined {
  const normalized = value?.trim();
  const parsed = parseMediaAssetReference(normalized);
  if (!parsed) return undefined;

  if (
    expectedPresetVersion !== undefined &&
    parsed.presetVersion !== expectedPresetVersion
  ) {
    return undefined;
  }

  if (expectedPreset) {
    const allowedPresets = Array.isArray(expectedPreset)
      ? expectedPreset
      : [expectedPreset];
    if (!allowedPresets.includes(parsed.preset)) return undefined;
  }

  return normalized;
}

export function resolveMediaAssetReference(
  reference: string | null | undefined,
  storageOrigin = PUBLIC_SUPABASE_CONFIG.url,
): string | null {
  const parsed = parseMediaAssetReference(reference);
  if (!parsed) return null;

  const encodedPath = parsed.path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return `${storageOrigin.replace(/\/+$/, "")}/storage/v1/object/public/${MEDIA_ASSET_BUCKET}/${encodedPath}`;
}

/** Database references are canonical; relative values are code-owned fixtures. */
export function resolveMediaAssetSource(
  value: string | null | undefined,
  storageOrigin: string = PUBLIC_SUPABASE_CONFIG.url,
): string | null {
  const input = value?.trim();
  if (!input) return null;
  const resolved = resolveMediaAssetReference(input, storageOrigin);
  if (resolved) return resolved;
  // Forma pré-resolvida: só a origem pública configurada + caminho canônico
  // do bucket (idempotente); qualquer outra origem é externa não-confiável.
  const publicPrefix =
    `${storageOrigin.replace(/\/+$/, "")}` +
    `/storage/v1/object/public/${MEDIA_ASSET_BUCKET}/`;
  if (input.startsWith(publicPrefix)) {
    return resolveMediaAssetReference(
      MEDIA_ASSET_REFERENCE_PREFIX + input.slice(publicPrefix.length),
      storageOrigin,
    );
  }
  if (input.startsWith("/") && !input.startsWith("//")) return input;
  return null;
}
