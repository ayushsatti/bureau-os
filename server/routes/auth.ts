import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { all, insert, one, run, update } from "../db.js";
import { addDays, hashPassword, id, now, sha256, token, verifyPassword, HttpError, badRequest } from "../util.js";
import { createSession, createUser, createWorkspaceFor, destroySession, memberships, publicUser, resolveAuth, WS_COOKIE, type UserRow } from "../auth/session.js";
import { enabledProviders, finishCallback, isProvider, linkIdentity, startUrl } from "../auth/oidc.js";
import { sendMail } from "../services/email.js";

const signupBody = z.object({ name: z.string().min(1).max(100), email: z.string().email(), password: z.string().min(8, "Use at least 8 characters").max(200), business: z.string().max(100).optional() });
const loginBody = z.object({ email: z.string().email(), password: z.string().min(1) });

export async function authRoutes(app: FastifyInstance) {
  const strict = { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } };

  app.get("/auth/providers", async () => ({ providers: enabledProviders(), signup_open: config.signup.open, email_enabled: !!config.smtp.host }));

  app.post("/auth/signup", strict, async (req, reply) => {
    if (!config.signup.open) throw new HttpError(403, "Sign-ups are closed on this server. Ask for an invite.", "signup_closed");
    const b = signupBody.parse(req.body);
    if (one("SELECT 1 FROM users WHERE email = ?", b.email.toLowerCase())) throw new HttpError(409, "There's already an account with that email. Try signing in.", "email_taken");
    const user = createUser(b.email, b.name, { passwordHash: hashPassword(b.password) });
    const invited = acceptPendingInvites(user);
    const wsId = invited ?? createWorkspaceFor(user.id, b.business?.trim() || `${b.name.split(" ")[0]}'s business`);
    createSession(reply, req, user.id);
    reply.setCookie(WS_COOKIE, wsId, { path: "/", sameSite: "lax" });
    return { user: publicUser(user), workspace_id: wsId };
  });

  app.post("/auth/login", strict, async (req, reply) => {
    const b = loginBody.parse(req.body);
    const user = one<UserRow>("SELECT * FROM users WHERE email = ?", b.email.toLowerCase());
    if (!user || !verifyPassword(b.password, user.password_hash)) throw new HttpError(401, "That email and password don't match.", "bad_credentials");
    createSession(reply, req, user.id);
    return { user: publicUser(user) };
  });

  app.post("/auth/logout", async (req, reply) => {
    destroySession(req, reply);
    return { ok: true };
  });

  app.get("/auth/me", async (req) => {
    const auth = resolveAuth(req);
    if (!auth.user) return { user: null };
    const identities = all("SELECT id, provider, email, created_at FROM identities WHERE user_id = ?", auth.user.id);
    return { user: publicUser(auth.user), workspace_id: auth.workspaceId, role: auth.role, memberships: memberships(auth.user.id), identities };
  });

  // ---- OpenID Connect: Claude, ChatGPT, Google
  app.get<{ Params: { provider: string }; Querystring: { link?: string; return?: string } }>("/auth/oidc/:provider/start", async (req, reply) => {
    const p = req.params.provider;
    if (!isProvider(p)) throw badRequest("Unknown sign-in provider");
    const auth = resolveAuth(req);
    const returnTo = req.query.return && req.query.return.startsWith("/") && !req.query.return.startsWith("//") ? req.query.return : null;
    return reply.redirect(startUrl(p, { linkUserId: req.query.link && auth.user ? auth.user.id : null, returnTo }));
  });

  app.get<{ Params: { provider: string }; Querystring: Record<string, string> }>("/auth/oidc/:provider/callback", async (req, reply) => {
    const p = req.params.provider;
    if (!isProvider(p)) throw badRequest("Unknown sign-in provider");
    try {
      const ident = await finishCallback(p, req.query);
      const existing = one<{ user_id: string }>("SELECT user_id FROM identities WHERE provider = ? AND subject = ?", p, ident.subject);
      let user: UserRow | undefined;
      if (ident.linkUserId) {
        if (existing && existing.user_id !== ident.linkUserId) throw new HttpError(409, "That account is already linked to another user.", "identity_taken");
        if (!existing) linkIdentity(ident.linkUserId, ident);
        user = one<UserRow>("SELECT * FROM users WHERE id = ?", ident.linkUserId);
        return reply.redirect(ident.returnTo ?? "/app/settings/account?linked=" + p);
      }
      if (existing) user = one<UserRow>("SELECT * FROM users WHERE id = ?", existing.user_id);
      else {
        // Link by email only when the provider says the email is verified.
        if (ident.email && ident.emailVerified) user = one<UserRow>("SELECT * FROM users WHERE email = ?", ident.email);
        if (!user) {
          if (!config.signup.open && !(ident.email && one("SELECT 1 FROM invites WHERE email = ? AND accepted_at IS NULL AND expires_at > ?", ident.email, now())))
            throw new HttpError(403, "Sign-ups are closed on this server. Ask for an invite.", "signup_closed");
          const email = ident.email ?? `${p}-${ident.subject.replace(/[^a-zA-Z0-9]/g, "").slice(0, 40)}@users.noreply.invalid`;
          if (one("SELECT 1 FROM users WHERE email = ?", email)) throw new HttpError(409, "An account with this email already exists. Sign in with your password, then link this account in Settings.", "email_taken");
          user = createUser(email, ident.name ?? email.split("@")[0], { verified: ident.emailVerified, avatar: ident.picture });
          const invited = acceptPendingInvites(user);
          if (!invited) createWorkspaceFor(user.id, `${(ident.name ?? "My").split(" ")[0]}'s business`);
        }
        linkIdentity(user.id, ident);
      }
      if (!user) throw new HttpError(400, "Couldn't sign you in.");
      createSession(reply, req, user.id);
      return reply.redirect(ident.returnTo ?? "/app");
    } catch (e: any) {
      const msg = encodeURIComponent(e?.message ?? "Sign-in failed");
      return reply.redirect(`/login?error=${msg}`);
    }
  });

  app.delete<{ Params: { id: string } }>("/auth/identities/:id", async (req) => {
    const auth = resolveAuth(req);
    if (!auth.user) throw new HttpError(401, "Sign in first.");
    const count = one<{ n: number }>("SELECT COUNT(*) n FROM identities WHERE user_id = ?", auth.user.id)!.n;
    if (!auth.user.password_hash && count <= 1) throw badRequest("Set a password first, or you'd lock yourself out.");
    run("DELETE FROM identities WHERE id = ? AND user_id = ?", req.params.id, auth.user.id);
    return { ok: true };
  });

  // ---- passwords
  app.post("/auth/password/forgot", strict, async (req) => {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const user = one<UserRow>("SELECT * FROM users WHERE email = ?", email.toLowerCase());
    if (user) {
      const t = token(32);
      insert("email_tokens", { id: id("etk"), user_id: user.id, kind: "reset", token_hash: sha256(t), expires_at: addDays(new Date(), 1) });
      await sendMail(null, { to: user.email, subject: `Reset your ${config.brand.name} password`, text: `Hi ${user.name},\n\nReset your password here (valid for 24 hours):\n${config.baseUrl}/reset?token=${t}\n\nIf you didn't ask for this, ignore this email.` });
    }
    return { ok: true, message: "If that email has an account, a reset link is on its way." };
  });

  app.post("/auth/password/reset", strict, async (req, reply) => {
    const b = z.object({ token: z.string().min(10), password: z.string().min(8).max(200) }).parse(req.body);
    const row = one<{ id: string; user_id: string; expires_at: string; used_at: string | null }>("SELECT * FROM email_tokens WHERE token_hash = ? AND kind = 'reset'", sha256(b.token));
    if (!row || row.used_at || row.expires_at < now()) throw badRequest("This reset link has expired. Ask for a new one.");
    update("users", row.user_id, { password_hash: hashPassword(b.password) });
    update("email_tokens", row.id, { used_at: now() });
    run("DELETE FROM sessions WHERE user_id = ?", row.user_id);
    createSession(reply, req, row.user_id);
    return { ok: true };
  });

  app.post("/auth/password/change", strict, async (req) => {
    const auth = resolveAuth(req);
    if (!auth.user) throw new HttpError(401, "Sign in first.");
    const b = z.object({ current: z.string().optional(), password: z.string().min(8).max(200) }).parse(req.body);
    if (auth.user.password_hash && !verifyPassword(b.current ?? "", auth.user.password_hash)) throw badRequest("Your current password isn't right.");
    update("users", auth.user.id, { password_hash: hashPassword(b.password) });
    return { ok: true };
  });

  // ---- invites
  app.get<{ Params: { token: string } }>("/auth/invite/:token", async (req) => {
    const inv = one<any>("SELECT i.email, i.role, w.name AS workspace FROM invites i JOIN workspaces w ON w.id = i.workspace_id WHERE i.token_hash = ? AND i.accepted_at IS NULL AND i.expires_at > ?", sha256(req.params.token), now());
    if (!inv) throw badRequest("This invite has expired or was already used.");
    return inv;
  });
  app.post<{ Params: { token: string } }>("/auth/invite/:token/accept", async (req, reply) => {
    const auth = resolveAuth(req);
    if (!auth.user) throw new HttpError(401, "Sign in or create an account first.");
    const inv = one<any>("SELECT * FROM invites WHERE token_hash = ? AND accepted_at IS NULL AND expires_at > ?", sha256(req.params.token), now());
    if (!inv) throw badRequest("This invite has expired or was already used.");
    if (!one("SELECT 1 FROM memberships WHERE workspace_id = ? AND user_id = ?", inv.workspace_id, auth.user.id))
      insert("memberships", { workspace_id: inv.workspace_id, user_id: auth.user.id, role: inv.role, created_at: now() });
    update("invites", inv.id, { accepted_at: now() });
    reply.setCookie(WS_COOKIE, inv.workspace_id, { path: "/", sameSite: "lax" });
    return { workspace_id: inv.workspace_id };
  });
}

/** If someone was invited by email, put them in that workspace instead of creating a new one. */
function acceptPendingInvites(user: UserRow): string | null {
  const inv = one<any>("SELECT * FROM invites WHERE email = ? COLLATE NOCASE AND accepted_at IS NULL AND expires_at > ? ORDER BY created_at DESC", user.email, now());
  if (!inv) return null;
  insert("memberships", { workspace_id: inv.workspace_id, user_id: user.id, role: inv.role, created_at: now() });
  update("invites", inv.id, { accepted_at: now() });
  return inv.workspace_id;
}
