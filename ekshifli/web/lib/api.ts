"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

type Options = { method?: string; json?: unknown; form?: FormData };

export async function api<T = any>(path: string, { method, json, form }: Options = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, {
      method: method ?? (json !== undefined || form ? "POST" : "GET"),
      headers: { "X-Requested-With": "ekshifli", ...(json !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: form ?? (json !== undefined ? JSON.stringify(json) : undefined),
    });
  } catch {
    throw new ApiError("لا يوجد اتصال بالإنترنت. تحقق من الشبكة ثم أعد المحاولة", 0);
  }
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(typeof body?.detail === "string" ? body.detail : "تعذر إكمال العملية. أعد المحاولة بعد قليل", r.status);
  return body as T;
}

export function useApi<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!path) return;
    const id = ++seq.current;
    setLoading(true);
    try {
      const d = await api<T>(path);
      if (id === seq.current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (id === seq.current) setError(e as ApiError);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}
