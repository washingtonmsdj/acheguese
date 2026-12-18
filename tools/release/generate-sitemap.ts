import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import dotenv from "dotenv";

import type { SitemapSurfaceKey } from "@/core/routing/seo/generateSitemap";
import { resolveLaunchTerritoryEnvironment } from "@/core/routing/config/territoryEnvironment";

/**
 * Refreshes the committed sitemap snapshot (public/sitemap.xml + chunks and
 * tools/release/sitemap-snapshot.json) OUTSIDE the production build.
 *
 * The build only validates the snapshot, so a degraded territorial data
 * plane (#305) cannot break deploys or silently publish a static fallback.
 * This refresh is the alarm point instead: bounded retries on transient
 * source errors, then a hard failure (GitHub annotation + exit 1) that
 * leaves the previous snapshot untouched. Schedule it (see
 * docs/08-roadmap/sitemap-snapshot-refresh.md) or run it manually:
 *
 *   npm run refresh:sitemap-snapshot
 */

dotenv.config({ path: ".env.local", override: true });
dotenv.config({ path: ".env", override: false });

const PRODUCTION_SITEMAP_BASE_URL = "https://acheguese.com.br";
const SNAPSHOT_MANIFEST_PATH = "tools/release/sitemap-snapshot.json";
const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [2_000, 5_000];

function isLocalBaseUrl(value: string | undefined): boolean {
  if (!value) return true;

  try {
    const { hostname } = new URL(value);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  } catch {
    return true;
  }
}

function configureSitemapBaseUrl(): void {
  const explicitSitemapBaseUrl = process.env.SITEMAP_PUBLIC_SITE_URL?.trim();
  if (explicitSitemapBaseUrl) {
    process.env.VITE_PUBLIC_SITE_URL = explicitSitemapBaseUrl;
    return;
  }

  if (isLocalBaseUrl(process.env.VITE_PUBLIC_SITE_URL?.trim())) {
    process.env.VITE_PUBLIC_SITE_URL = PRODUCTION_SITEMAP_BASE_URL;
  }
}

/**
 * Emergency-only escape hatch. Default refresh requires the remote source;
 * the old build-time behaviour (VERCEL=1 implying fallback) is gone because
 * the build no longer generates the sitemap at all.
 */
function allowTransientSourceFallback(): boolean {
  return process.env.SITEMAP_ALLOW_TRANSIENT_SOURCE_FALLBACK === "1";
}

function alarm(message: string): void {
  console.error(`::error title=Sitemap snapshot refresh::${message}`);
  console.error(`[refresh-sitemap-snapshot] ALARM: ${message}`);
}

async function writeSnapshotManifest(summary: {
  source: string;
  files: string[];
  urls: number;
  locations: number;
  groups: number;
}): Promise<void> {
  const files = [];
  for (const filename of summary.files) {
    const contents = await readFile(resolve(process.cwd(), "public", filename));
    files.push({
      path: `public/${filename}`,
      sha256: createHash("sha256").update(contents).digest("hex"),
      urlCount: contents.toString("utf8").split("<loc>").length - 1,
    });
  }

  const manifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    source: summary.source,
    urlCount: summary.urls,
    locations: summary.locations,
    groups: summary.groups,
    files,
    refreshCommand: "npm run refresh:sitemap-snapshot",
    notes:
      "Committed snapshot consumed by the production build. Refresh outside the build; never overwrite from static fallback.",
  };

  await writeFile(
    resolve(process.cwd(), SNAPSHOT_MANIFEST_PATH),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
}

async function main() {
  configureSitemapBaseUrl();

  const [
    { generateAndSaveSitemap, isTransientSitemapSourceError },
    { logger },
    { isProductModuleEnabled, isPlatformCapabilityEnabled },
  ] = await Promise.all([
    import("@/core/routing/seo/generateSitemap"),
    import("@/shared/utils/logger"),
    import("@/shared/config/lifecycleRegistry"),
  ]);

  const isSurfaceEnabled = (surface: SitemapSurfaceKey): boolean => {
    switch (surface) {
      case "business":
      case "gastronomy":
      case "services":
      case "classifieds":
      case "touristPoints":
      case "mobility":
      case "community":
      case "events":
      case "jobs":
      case "education":
        return isProductModuleEnabled(surface);
      case "map":
      case "nearby":
        return isPlatformCapabilityEnabled(surface);
      default:
        return false;
    }
  };

  const launchEnvironment = resolveLaunchTerritoryEnvironment(process.env);
  const allowFallback = allowTransientSourceFallback();

  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const summary = await generateAndSaveSitemap({
        isSurfaceEnabled,
        launchCityPath: launchEnvironment.cityPath,
        allowTransientSourceFallback: allowFallback,
        requireRemoteSource: !allowFallback,
      });

      if (summary.source !== "remote") {
        alarm(
          "snapshot refreshed from static fallback because " +
            "SITEMAP_ALLOW_TRANSIENT_SOURCE_FALLBACK=1; manifest not updated, " +
            "do not commit this as a remote snapshot",
        );
        process.exitCode = 1;
        return;
      }

      await writeSnapshotManifest(summary);
      logger.info("scripts.refresh-sitemap-snapshot.success", {
        attempt,
        urls: summary.urls,
        locations: summary.locations,
        groups: summary.groups,
      });
      return;
    } catch (error) {
      lastError = error;
      const transient = isTransientSitemapSourceError(error);
      if (!transient || attempt === MAX_ATTEMPTS) break;
      const delay = RETRY_DELAYS_MS[attempt - 1] ?? 5_000;
      console.warn(
        `[refresh-sitemap-snapshot] transient source failure; ` +
          `retrying (${attempt + 1}/${MAX_ATTEMPTS}) in ${delay}ms`,
      );
      await new Promise((resolveDelay) => setTimeout(resolveDelay, delay));
    }
  }

  alarm(
    `refresh failed after ${MAX_ATTEMPTS} bounded attempt(s); ` +
      "previous committed snapshot left untouched. " +
      "Check the territorial data plane (#305) before retrying.",
  );
  throw lastError;
}

main().catch((error) => {
  console.error("[refresh-sitemap-snapshot] failure", error);
  process.exitCode = 1;
});
