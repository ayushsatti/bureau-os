import type { FastifyRequest } from "fastify";
import { one, parseJson } from "../db.js";
import { resolveAuth, type Auth } from "../auth/session.js";
import { HttpError, forbidden } from "../util.js";
import type { OpContext, Role, Via } from "../ops/registry.js";
import { config } from "../config.js";

const RANK: Record<Role, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };

export function authOf(req: FastifyRequest): Auth {
  return ((req as any)._auth ??= resolveAuth(req));
}

/** Signed-in user (cookie) or API key; enforces CSRF header for cookie writes and the workspace's billing lock. */
export function requireCtx(req: FastifyRequest, opts: { minRole?: Role; allowApiKey?: boolean; via?: Via; allowLocked?: boolean } = {}): OpContext & { auth: Auth } {
  const auth = authOf(req);
  if (!auth.user && !auth.apiKey) throw new HttpError(401, "Please sign in.", "unauthenticated");
  if (auth.apiKey && opts.allowApiKey === false) throw forbidden("This needs a signed-in person, not an API key.");
  if (auth.user && !["GET", "HEAD", "OPTIONS"].includes(req.method) && req.headers["x-bureau-csrf"] !== "1")
    throw new HttpError(403, "Missing request header. Reload the page and try again.", "csrf");
  if (!auth.workspaceId || !auth.role) throw new HttpError(403, "You're not part of a workspace yet.", "no_workspace");
  if (opts.minRole && RANK[auth.role] < RANK[opts.minRole]) throw forbidden(`This needs the ${opts.minRole} role.`);
  if (config.billing.enabled && !opts.allowLocked && req.method !== "GET") {
    const ws = one<{ subscription_status: string; trial_ends_at: string | null }>("SELECT subscription_status, trial_ends_at FROM workspaces WHERE id = ?", auth.workspaceId);
    if (ws && isLocked(ws)) throw new HttpError(402, "Your plan has ended. Choose a plan in Settings → Billing to keep working.", "payment_required");
  }
  return {
    auth,
    workspaceId: auth.workspaceId,
    role: auth.role,
    via: opts.via ?? (auth.apiKey ? "api" : "ui"),
    actor: auth.apiKey ? { type: "api", id: auth.apiKey.id, name: `API key: ${auth.apiKey.name}` } : { type: "user", id: auth.user!.id, name: auth.user!.name },
  };
}

export function isLocked(ws: { subscription_status: string; trial_ends_at: string | null }) {
  if (["active", "past_due"].includes(ws.subscription_status)) return false;
  if (ws.subscription_status === "trialing") return !!ws.trial_ends_at && ws.trial_ends_at < new Date().toISOString();
  return true;
}

export function wsSettings(workspaceId: string) {
  return parseJson<Record<string, any>>(one<{ settings: string }>("SELECT settings FROM workspaces WHERE id = ?", workspaceId)?.settings, {});
}
