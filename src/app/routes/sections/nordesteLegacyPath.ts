import { LEGACY_NORDESTE_BASE, NORDESTE_HOME } from "@/app/pages/nordeste/areas";

/** `/home-nordeste/<resto>` -> `/<resto>`; preserva `?query` e `#hash`. */
export function toOfficialNordestePath(
  pathname: string,
  search = "",
  hash = "",
): string {
  const rawRest =
    pathname === LEGACY_NORDESTE_BASE
      ? ""
      : pathname.startsWith(`${LEGACY_NORDESTE_BASE}/`)
        ? pathname.slice(LEGACY_NORDESTE_BASE.length)
        : pathname;
  // Colapsa barras duplicadas: `/home-nordeste//gastronomia` gerava
  // `//gastronomia`, que o navegador le como URL protocol-relative.
  const rest = rawRest.replace(/\/{2,}/g, "/").replace(/\/+$/, "");
  const official = rest
    ? rest.startsWith("/")
      ? rest
      : `/${rest}`
    : NORDESTE_HOME;
  return `${official}${search}${hash}`;
}
