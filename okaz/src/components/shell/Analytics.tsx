"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Privacy-light product analytics. Does nothing unless NEXT_PUBLIC_POSTHOG_KEY is set.
 * Sends only pageview path + an anonymous random id (no phone, name or user id) to PostHog's capture API.
 */
const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://eu.i.posthog.com";

function anonId() {
  try {
    let id = localStorage.getItem("okaz_aid");
    if (!id) { id = crypto.randomUUID(); localStorage.setItem("okaz_aid", id); }
    return id;
  } catch { return "anonymous"; }
}

export function Analytics() {
  const path = usePathname();
  useEffect(() => {
    if (!KEY) return;
    const body = JSON.stringify({ api_key: KEY, event: "$pageview", distinct_id: anonId(), properties: { $current_url: location.origin + path, $pathname: path } });
    fetch(`${HOST}/capture/`, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
  }, [path]);
  return null;
}
