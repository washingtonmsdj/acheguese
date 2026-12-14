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
 * When active, the app runs with a local stub session and the route guards
 * let the preserved mobility areas (driver, motoboy, passenger) and the
 * admin side of mobility render with example fixtures instead of a real
 * login. When inactive, every consumer behaves exactly as before.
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
export const DEV_BYPASS_PASSENGER_PROFILE_ID =
  "00000000-0000-4000-8000-000000000004";
export const DEV_BYPASS_ADMIN_PROFILE_ID =
  "00000000-0000-4000-8000-000000000005";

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
 * page. The passenger flow lives outside the Central (`/mobilidade/*` plus
 * the public `/track/:token` share page); the standalone `/mobilidade/
 * motorista|motoboy` pages keep resolving to their own areas. Anything else
 * keeps the original driver showcase behavior of the dev-bypass package.
 */
export type DevBypassArea = "motorista" | "motoboy" | "passageiro" | "admin";

export function resolveDevBypassArea(): DevBypassArea {
  if (typeof window === "undefined") return "motorista";
  const { pathname } = window.location;
  if (pathname.startsWith("/admin")) return "admin";
  if (pathname.startsWith("/central/motoboy")) return "motoboy";
  if (pathname.startsWith("/mobilidade/motorista")) return "motorista";
  if (pathname.startsWith("/mobilidade/motoboy")) return "motoboy";
  if (
    pathname === "/mobilidade" ||
    pathname.startsWith("/mobilidade/") ||
    pathname.startsWith("/track/")
  ) {
    return "passageiro";
  }
  return "motorista";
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

/**
 * Passenger persona of the same stub account (onda-pc-1, frente
 * dev-bypass-passageiro). One stub user, several profiles — the same shape
 * a real account has (a person can ride and drive). Her own profile id
 * (`...0004`) is what partitions the passenger fixtures: the ride read
 * model is keyed by the stub user id, and every fixture ride carries this
 * profile as `passenger_profile_id`. `profileType: "personal"` matches the
 * lookup the passenger flow itself performs (`getProfileByType(user.id,
 * "personal")` in `useMobilidade.createRide`).
 */
/**
 * Profile-photo stand-in for the driver persona (onda-pc-1, frente
 * dev-cadastro). The stub session profile carries `avatarUrl: null`, so
 * the Cadastro page rendered its "Foto: Pendente" state in both areas.
 * The identity hook's dev branch presents this inline SVG (initials of
 * the persona, no external request — it also works offline) as the
 * driver area's photo, while the motoboy area keeps the pending state:
 * the two real states of that page, one per area. Display-only fixture
 * choice, declared in the front report — in production the photo is a
 * single account-wide upload.
 */
export const DEV_BYPASS_DRIVER_AVATAR_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96'%3E%3Crect width='96' height='96' fill='%232563eb'/%3E%3Ctext x='48' y='61' font-family='Arial, sans-serif' font-size='34' font-weight='bold' fill='%23ffffff' text-anchor='middle'%3ECM%3C/text%3E%3C/svg%3E";

/**
 * Admin persona of the same stub account (onda-pc-1, frente
 * dev-admin-mobilidade). Admin-ness in this product is a USER-level role
 * (the `role-rpc` edge function answers per user id), not a profile type —
 * `ProfileType` has no "admin" — so this profile is the account's personal
 * profile presenting the admin console, and the admin authorization itself
 * is granted by the dev branches in `AdminLayout` and `useAdminGuard`
 * under this same gate. It exists so the session seed can put a coherent
 * active profile on `/admin/*` instead of the driver profile.
 */
export const DEV_BYPASS_ADMIN_PROFILE: SessionProfileView = {
  id: DEV_BYPASS_ADMIN_PROFILE_ID,
  userId: DEV_BYPASS_USER_ID,
  displayName: "Admin (DEV)",
  name: "Administrador Dev",
  username: "admin.dev",
  avatarUrl: null,
  bio: null,
  profileType: "personal",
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

export const DEV_BYPASS_PASSENGER_PROFILE: SessionProfileView = {
  id: DEV_BYPASS_PASSENGER_PROFILE_ID,
  userId: DEV_BYPASS_USER_ID,
  displayName: "Mariana Duarte (DEV)",
  name: "Mariana Duarte",
  username: "mariana.duarte.dev",
  avatarUrl: null,
  bio: null,
  profileType: "personal",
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
