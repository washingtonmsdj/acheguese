/**
 * Raw-text inputs of the Business edit form.
 *
 * Especialidades/facilidades and latitude/longitude are edited as text but
 * stored as string[] / number. The page keeps the raw text the user typed
 * (so a trailing comma or decimal separator is never eaten by a controlled
 * re-render) and writes only the parsed value into the form. Dirty state is
 * then computed by react-hook-form against the hydrated baseline using the
 * parsed value: retyping the same list/coordinate with different spacing or
 * with "." instead of "," is not a change, while adding/removing an item or
 * moving the coordinate is.
 */

export function parseCommaSeparatedList(text: string): string[] {
  return text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function formatCommaSeparatedList(items: readonly string[] | undefined): string {
  return (items ?? []).join(", ");
}

/**
 * Parses a coordinate typed with a comma or dot decimal separator
 * ("-12,9714" / "-12.9714"), including a trailing separator while typing
 * ("-12," -> -12). Empty text clears the coordinate. Anything else
 * incomplete or invalid ("-", "abc", "1,2,3") yields NaN so form validation
 * blocks the save instead of silently keeping or clearing the old value.
 */
export function parseCoordinateInput(text: string): number | undefined {
  const normalized = text.trim().replace(",", ".");
  if (normalized === "") return undefined;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}

/** Baseline text for a stored coordinate, in pt-BR decimal-comma form. */
export function formatCoordinateInput(value: number | null | undefined): string {
  return value == null ? "" : String(value).replace(".", ",");
}
