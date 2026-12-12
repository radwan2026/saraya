/**
 * Push notifications via Firebase Cloud Messaging.
 * Disabled until FCM_PROJECT_ID + FCM_SERVICE_ACCOUNT_JSON are configured AND
 * device tokens are collected (requires the Firebase web SDK on the client).
 * In-app notifications + realtime SSE work without it.
 */
export function pushEnabled() {
  return !!(process.env.FCM_PROJECT_ID && process.env.FCM_SERVICE_ACCOUNT_JSON);
}

export async function sendPush(_userId: string, _payload: { title: string; body?: string; link?: string }) {
  if (!pushEnabled()) return { sent: false, reason: "fcm_not_configured" as const };
  // Integration point: exchange the service account for an OAuth token and POST to
  // https://fcm.googleapis.com/v1/projects/{FCM_PROJECT_ID}/messages:send for each device token.
  return { sent: false, reason: "device_tokens_not_implemented" as const };
}
