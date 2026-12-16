import {
  addBreadcrumb,
  addIntegration,
  browserTracingIntegration,
  captureException,
  captureMessage,
  init,
  setContext,
  setUser,
  showReportDialog,
} from "@sentry/react";

/**
 * Named-import facade over @sentry/react. Importing the SDK as a namespace
 * (import("@sentry/react")) retains every re-exported integration in the
 * vendor-sentry chunk, including Session Replay. Listing only the core
 * functions used by sentry.config.ts lets Rollup tree-shake the rest;
 * replay is loaded separately through sentryReplay.ts after consent.
 */
export const sentryCore = {
  addBreadcrumb,
  addIntegration,
  browserTracingIntegration,
  captureException,
  captureMessage,
  init,
  setContext,
  setUser,
  showReportDialog,
};

export type SentryCore = typeof sentryCore;
