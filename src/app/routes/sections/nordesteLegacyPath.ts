import { LEGACY_NORDESTE_BASE, NORDESTE_BASE, NORDESTE_HOME } from "@/app/pages/nordeste/areas";

/** `/home-nordeste/<resto>` -> `/<resto>`; preserva `?query` e `#hash`. */
export function toOfficialNordestePath(
  pathname: string,
  search = "",
  hash = "",
): string {
  const rest =
    pathname === LEGACY_NORDESTE_BASE
      ? ""
      : pathname.startsWith(`${LEGACY_NORDESTE_BASE}/`)
        ? pathname.slice(LEGACY_NORDESTE_BASE.length).replace(/\/+$/, "")
        : pathname;
  return `${rest ? `${NORDESTE_BASE}${rest}` : NORDESTE_HOME}${search}${hash}`;
}
