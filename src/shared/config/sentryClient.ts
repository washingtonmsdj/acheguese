/**
 * Lazy bridge for application telemetry.
 *
 * Runtime consumers import this lightweight module. The Sentry configuration
 * and SDK stay in a separate asynchronous chunk until telemetry is actually
 * requested or the application bootstrap initializes observability.
 */
type SentryModule = typeof import("./sentry.config");

let sentryModulePromise: Promise<SentryModule> | null = null;

function loadSentryModule(): Promise<SentryModule> {
  sentryModulePromise ??= import("./sentry.config").catch((error: unknown) => {
    sentryModulePromise = null;
    throw error;
  });

  return sentryModulePromise;
}

function dispatchSentry(
  operation: (sentry: SentryModule) => void,
): void {
  void loadSentryModule()
    .then(operation)
    .catch(() => undefined);
}

export const captureSentryException: SentryModule["captureSentryException"] = (
  ...args
) => {
  dispatchSentry((sentry) => sentry.captureSentryException(...args));
};

export const captureSentryMessage: SentryModule["captureSentryMessage"] = (
  ...args
) => {
  dispatchSentry((sentry) => sentry.captureSentryMessage(...args));
};

export const addSentryBreadcrumb: SentryModule["addSentryBreadcrumb"] = (
  ...args
) => {
  dispatchSentry((sentry) => sentry.addSentryBreadcrumb(...args));
};
