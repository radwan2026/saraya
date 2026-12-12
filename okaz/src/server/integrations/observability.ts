/**
 * Error reporting hook. Logs locally; when SENTRY_DSN is set, forward to Sentry
 * by installing @sentry/nextjs and calling Sentry.captureException here.
 */
export function reportError(err: unknown, context?: Record<string, unknown>) {
  console.error("[okaz:error]", err instanceof Error ? err.stack || err.message : err, context ?? "");
}
export const observabilityStatus = () => ({
  sentry: process.env.SENTRY_DSN ? "dsn_set_sdk_not_installed" : "disabled",
  posthog: process.env.NEXT_PUBLIC_POSTHOG_KEY ? "enabled" : "disabled",
});
