import type { SessionProfileView } from "@/core/profiles/views/SessionProfileView";
import type { User } from "../types";

/**
 * DEV-ONLY auth bypass (onda-pc-1, frente dev-bypass).
 *
 * Active ONLY when BOTH conditions hold:
 *  1. `import.meta.env.DEV` — Vite statically replaces this with `false` in
 *     production builds, so every consumer of this gate is dead code there.
 *  2. `VITE_DEV_BYPASS_AUTH=1` — set in an unversioned `.env.local`
 *     (git-ignored: `.env.local` / `.env.*.local`), never in a committed file.
 *
 * When active, the app runs with a local stub session (driver profile) and
 * the route guards let the driver area render with example fixtures instead
 * of a real login. When inactive, every consumer behaves exactly as before.
 */
export function isDevAuthBypassEnabled(): boolean {
  return (
    import.meta.env.DEV === true &&
    import.meta.env.VITE_DEV_BYPASS_AUTH === "1"
  );
}

export const DEV_BYPASS_USER_ID = "00000000-0000-4000-8000-000000000001";
export const DEV_BYPASS_DRIVER_PROFILE_ID =
  "00000000-0000-4000-8000-000000000002";
export const DEV_BYPASS_MOTOBOY_PROFILE_ID =
  "00000000-0000-4000-8000-000000000003";

/**
 * Which preserved mobility area the current page belongs to.
 *
 * The Central driver/motoboy subtrees share the same data seams
 * (`useDriverProfileIdentity`, `useDriverDashboardBase`), and the seams
 * cannot tell the areas apart by query scope alone — the entregas/ganhos
 * layouts of BOTH areas run through the motorista-scoped dashboard hook.
 * The route is the only uniform signal, so the dev gate resolves the area
 * from the pathname (same prefixes as `core/mobility/routes/mobilityRoutes`).
 * Pages remount on navigation, so resolving at render time is stable per
 * page. Anything outside `/central/motoboy` keeps the original driver
 * showcase behavior of the dev-bypass package.
 */
export type DevBypassArea = "motorista" | "motoboy";

export function resolveDevBypassArea(): DevBypassArea {
  if (typeof window === "undefined") return "motorista";
  return window.location.pathname.startsWith("/central/motoboy")
    ? "motoboy"
    : "motorista";
}

export const DEV_BYPASS_USER: User = {
  id: DEV_BYPASS_USER_ID,
  email: "motorista.dev@acheguese.local",
  emailConfirmed: true,
  createdAt: "2026-01-05T12:00:00.000Z",
};

export const DEV_BYPASS_DRIVER_PROFILE: SessionProfileView = {
  id: DEV_BYPASS_DRIVER_PROFILE_ID,
  userId: DEV_BYPASS_USER_ID,
  displayName: "Carlos Menezes (DEV)",
  name: "Carlos Menezes",
  username: "carlos.menezes.dev",
  avatarUrl: null,
  bio: null,
  profileType: "driver",
  city: "Salvador",
  neighborhood: "Nordeste de Amaralina",
  state: "BA",
  street: null,
  phone: null,
  whatsapp: null,
  locationId: null,
  isActive: true,
  verified: true,
  createdAt: "2026-01-05T12:00:00.000Z",
};
