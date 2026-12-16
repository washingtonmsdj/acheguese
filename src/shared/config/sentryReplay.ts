import { getReplay, replayIntegration } from "@sentry/react";

/**
 * Session Replay is loaded only through a dynamic import of this module,
 * after analytics consent is granted and the session is sampled in.
 * Keeping the integration factory here (instead of in sentry.config.ts)
 * lets Rollup place the replay/rrweb code in its own lazy chunk
 * (vendor-sentry-replay in vite.config.ts) instead of vendor-sentry,
 * so visitors who never opt in never download it.
 */
export function createSentryReplayIntegration() {
  return replayIntegration({
    maskAllText: true,
    blockAllMedia: true,
  });
}

export { getReplay };
