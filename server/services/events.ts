import { EventEmitter } from "node:events";
import crypto from "node:crypto";
import { all, insert, run } from "../db.js";
import { id, now, isPrivateHost } from "../util.js";
import { config } from "../config.js";

/** In-process event bus. The SSE stream and webhooks listen here. */
export const bus = new EventEmitter();
bus.setMaxListeners(1000);

export interface BusEvent {
  workspaceId: string;
  type: string;
  data?: Record<string, unknown>;
}

export function emit(workspaceId: string, type: string, data: Record<string, unknown> = {}) {
  const ev: BusEvent = { workspaceId, type, data };
  bus.emit("event", ev);
  if (!config.isTest) void deliverWebhooks(ev).catch(() => {});
}

export type Actor = { type: "user" | "agent" | "api" | "system"; id?: string | null; name?: string };

export function logActivity(workspaceId: string, actor: Actor, action: string, target?: { type: string; id: string }, detail: Record<string, unknown> = {}) {
  insert("activity", {
    id: id("act"),
    workspace_id: workspaceId,
    actor_type: actor.type,
    actor_id: actor.id ?? null,
    action,
    target_type: target?.type ?? null,
    target_id: target?.id ?? null,
    detail: { ...detail, actor_name: actor.name },
    created_at: now(),
  });
  emit(workspaceId, "activity", { action, target });
}

/** Outbound webhooks, signed with HMAC-SHA256 in the X-Bureau-Signature header. */
export async function deliverWebhooks(ev: BusEvent) {
  if (ev.type === "activity" || ev.type.startsWith("job.step")) return;
  const hooks = all<{ id: string; url: string; events: string; secret: string }>(
    "SELECT id, url, events, secret FROM webhooks WHERE workspace_id = ? AND active = 1",
    ev.workspaceId,
  );
  for (const h of hooks) {
    const wanted = h.events.split(",").map((s) => s.trim());
    if (!wanted.includes("*") && !wanted.some((w) => w === ev.type || (w.endsWith(".*") && ev.type.startsWith(w.slice(0, -1))))) continue;
    let host = "";
    try {
      host = new URL(h.url).hostname;
    } catch {
      continue;
    }
    if (config.isProd && isPrivateHost(host)) continue;
    const body = JSON.stringify({ id: id("evt"), type: ev.type, created_at: now(), data: ev.data });
    const ts = Math.floor(Date.now() / 1000).toString();
    const sig = crypto.createHmac("sha256", h.secret).update(`${ts}.${body}`).digest("hex");
    let status = 0;
    try {
      const res = await fetch(h.url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-bureau-timestamp": ts, "x-bureau-signature": `sha256=${sig}` },
        body,
        signal: AbortSignal.timeout(8000),
      });
      status = res.status;
    } catch {
      status = 0;
    }
    run("UPDATE webhooks SET last_status = ?, last_attempt_at = ? WHERE id = ?", status, now(), h.id);
  }
}
