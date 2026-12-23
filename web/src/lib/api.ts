export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), "x-bureau-csrf": "1" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith("/auth/") && location.pathname.startsWith("/app")) {
      location.href = `/login?return=${encodeURIComponent(location.pathname)}`;
    }
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`, data?.code);
  }
  return data as T;
}

export const api = {
  get: <T = any>(url: string) => request<T>("GET", url),
  post: <T = any>(url: string, body: unknown = {}) => request<T>("POST", url, body),
  patch: <T = any>(url: string, body: unknown = {}) => request<T>("PATCH", url, body),
  put: <T = any>(url: string, body: unknown = {}) => request<T>("PUT", url, body),
  del: <T = any>(url: string) => request<T>("DELETE", url),
};

export const qs = (o: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

type Listener = (type: string, data: any) => void;
const listeners = new Set<Listener>();
let source: EventSource | null = null;
let retry = 1000;

/** One shared Server-Sent Events connection for live updates. */
export function connectStream() {
  if (source) return;
  source = new EventSource("/api/app/stream");
  const types = ["job.created", "job.updated", "job.step", "message.created", "question.created", "question.answered", "record.changed", "activity", "usage", "team.changed", "document.created", "inbox.received"];
  for (const t of types) source.addEventListener(t, (e) => {
    let data: any = {};
    try {
      data = JSON.parse((e as MessageEvent).data);
    } catch {}
    listeners.forEach((l) => l(t, data));
  });
  source.onopen = () => (retry = 1000);
  source.onerror = () => {
    source?.close();
    source = null;
    setTimeout(connectStream, (retry = Math.min(retry * 2, 30000)));
  };
}
export function onLive(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
