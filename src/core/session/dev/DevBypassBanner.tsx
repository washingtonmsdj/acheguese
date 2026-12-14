/**
 * Visible marker rendered only while the DEV auth bypass is active
 * (see devAuthBypass.ts). It exists so a dev showcase can never be
 * mistaken for production: login is skipped and all data is example data.
 */
export function DevBypassBanner() {
  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-0 z-[9999] bg-amber-400 px-3 py-1.5 text-center text-xs font-bold tracking-wide text-amber-950 shadow"
    >
      MODO DEV — login ignorado · dados de exemplo
    </div>
  );
}

export default DevBypassBanner;
