import crypto from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { config } from "../config.js";
import { all, insert, one, run } from "../db.js";
import { addDays, id, now, sha256, token, HttpError } from "../util.js";
import type { Role } from "../ops/registry.js";

export const SESSION_COOKIE = "bsid";
export const WS_COOKIE = "bws";
export const LOCAL_COOKIE = "blocal";

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** The single owner of a desktop (local mode) install. Created on first launch; no password, no email needed. */
export function ensureLocalOwner(): { user: UserRow; workspaceId: string } {
  let user = one<UserRow>("SELECT * FROM users WHERE email = 'owner@local.bureau'");
  if (!user) {
    const name = (process.env.USERNAME || process.env.USER || "Owner").replace(/^./, (c) => c.toUpperCase());
    user = createUser("owner@local.bureau", name, { verified: true });
    createWorkspaceFor(user.id, "My business");
  }
  const m = memberships(user.id)[0];
  return { user, workspaceId: m.workspace_id };
}
let _owner: { user: UserRow; workspaceId: string } | null = null;
function localOwner() {
  if (!_owner || !one("SELECT 1 FROM users WHERE id = ?", _owner.user.id)) _owner = ensureLocalOwner();
  else _owner.user = one<UserRow>("SELECT * FROM users WHERE id = ?", _owner.user.id)!;
  return _owner;
}
const SESSION_DAYS = 30;

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string | null;
  email_verified: number;
  avatar_url: string | null;
  is_superadmin: number;
  created_at: string;
}

export interface Auth {
  user: UserRow | null;
  apiKey: { id: string; workspace_id: string; scopes: string[]; name: string } | null;
  workspaceId: string | null;
  role: Role | null;
}

export function createSession(reply: FastifyReply, req: FastifyRequest, userId: string) {
  const t = token(32);
  insert("sessions", { id: sha256(t), user_id: userId, created_at: now(), expires_at: addDays(new Date(), SESSION_DAYS), ip: req.ip, user_agent: String(req.headers["user-agent"] ?? "").slice(0, 300) });
  run("UPDATE users SET last_login_at = ? WHERE id = ?", now(), userId);
  reply.setCookie(SESSION_COOKIE, t, { path: "/", httpOnly: true, sameSite: "lax", secure: config.baseUrl.startsWith("https://"), maxAge: SESSION_DAYS * 86400 });
}

export function destroySession(req: FastifyRequest, reply: FastifyReply) {
  const t = req.cookies[SESSION_COOKIE];
  if (t) run("DELETE FROM sessions WHERE id = ?", sha256(t));
  reply.clearCookie(SESSION_COOKIE, { path: "/" });
}

export function memberships(userId: string) {
  return all<{ workspace_id: string; role: Role; name: string; slug: string; brand: string; onboarded: number }>(
    "SELECT m.workspace_id, m.role, w.name, w.slug, w.brand, w.onboarded FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = ? ORDER BY m.created_at",
    userId,
  );
}

export function resolveAuth(req: FastifyRequest): Auth {
  const authz = String(req.headers.authorization ?? "");
  if (authz.toLowerCase().startsWith("bearer ")) {
    const raw = authz.slice(7).trim();
    if (raw.startsWith("bk_")) {
      const key = one<{ id: string; workspace_id: string; scopes: string; name: string; revoked_at: string | null }>("SELECT * FROM api_keys WHERE key_hash = ?", sha256(raw));
      if (!key || key.revoked_at) throw new HttpError(401, "This API key is not valid.", "invalid_api_key");
      run("UPDATE api_keys SET last_used_at = ? WHERE id = ?", now(), key.id);
      const scopes = key.scopes.split(",").map((s) => s.trim());
      return { user: null, apiKey: { id: key.id, workspace_id: key.workspace_id, scopes, name: key.name }, workspaceId: key.workspace_id, role: scopes.includes("write") ? "member" : "viewer" };
    }
  }
  if (config.local.enabled && config.local.token) {
    const lt = req.cookies?.[LOCAL_COOKIE] ?? req.headers["x-bureau-local"];
    if (lt && safeEqual(String(lt), config.local.token)) {
      const owner = localOwner();
      if (owner) return { user: owner.user, apiKey: null, workspaceId: owner.workspaceId, role: "owner" };
    }
  }
  const t = req.cookies?.[SESSION_COOKIE];
  if (!t) return { user: null, apiKey: null, workspaceId: null, role: null };
  const s = one<{ user_id: string; expires_at: string }>("SELECT user_id, expires_at FROM sessions WHERE id = ?", sha256(t));
  if (!s || s.expires_at < now()) return { user: null, apiKey: null, workspaceId: null, role: null };
  const user = one<UserRow>("SELECT * FROM users WHERE id = ?", s.user_id) ?? null;
  if (!user) return { user: null, apiKey: null, workspaceId: null, role: null };
  const wanted = String(req.headers["x-workspace-id"] ?? req.cookies?.[WS_COOKIE] ?? "");
  const ms = memberships(user.id);
  const m = ms.find((x) => x.workspace_id === wanted) ?? ms[0];
  return { user, apiKey: null, workspaceId: m?.workspace_id ?? null, role: m?.role ?? null };
}

export function publicUser(u: UserRow) {
  return { id: u.id, email: u.email, name: u.name, avatar_url: u.avatar_url, email_verified: !!u.email_verified, is_superadmin: !!u.is_superadmin, has_password: !!u.password_hash };
}

/** New users get a workspace of their own straight away (owner role, trial). */
export function createWorkspaceFor(userId: string, name: string) {
  const wid = id("ws");
  let slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "business";
  if (one("SELECT 1 FROM workspaces WHERE slug = ?", slug)) slug = `${slug}-${wid.slice(-5)}`;
  insert("workspaces", {
    id: wid,
    name,
    slug,
    settings: { timezone: "UTC", currency: "USD", approvals: { send_email: "ask", send_invoice: "ask", publish_content: "ask", delete_records: "ask", run_commands: "ask" }, monthly_budget_usd: 50, web_search: false, inbound_token: token(18) },
    plan: config.billing.enabled ? "trial" : "self-hosted",
    subscription_status: config.billing.enabled ? "trialing" : "active",
    trial_ends_at: config.billing.enabled ? addDays(new Date(), config.billing.trialDays) : null,
    created_at: now(),
  });
  insert("memberships", { workspace_id: wid, user_id: userId, role: "owner", created_at: now() });
  return wid;
}

export function createUser(email: string, name: string, opts: { passwordHash?: string | null; verified?: boolean; avatar?: string | null } = {}) {
  const uid = id("usr");
  insert("users", {
    id: uid,
    email: email.toLowerCase(),
    name,
    password_hash: opts.passwordHash ?? null,
    email_verified: opts.verified ? 1 : 0,
    avatar_url: opts.avatar ?? null,
    is_superadmin: config.signup.superadmins.includes(email.toLowerCase()) ? 1 : 0,
    created_at: now(),
  });
  return one<UserRow>("SELECT * FROM users WHERE id = ?", uid)!;
}
