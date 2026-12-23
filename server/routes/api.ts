import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { all, insert, one, parseJson, run, update } from "../db.js";
import { encrypt, id, now, sha256, token, addDays, HttpError, badRequest, notFound, truncate } from "../util.js";
import { executeOp, listOps, APPROVAL_CATEGORIES } from "../ops/registry.js";
import { handleCommand } from "./local.js";
import { engineReady } from "../agents/local-cli.js";
import { requireCtx, authOf, wsSettings, isLocked } from "./context.js";
import { bus, logActivity, type BusEvent } from "../services/events.js";
import { publicUser, memberships, WS_COOKIE, createWorkspaceFor } from "../auth/session.js";
import { sendToAgent, monthSpend, budgetFor, type AgentRow } from "../agents/runtime.js";
import { designTeam, applyTeamPlan, type BusinessProfile } from "../agents/builder.js";
import { MODELS, testKey } from "../agents/providers.js";
import { libraryStats, libraryAvailable } from "../content/library.js";
import { emailConfigured, sendMail } from "../services/email.js";
import { pushEnabled } from "../services/push.js";
import { createInboxMessage, overview } from "../ops/business.js";
import { loadSampleData, removeSampleData } from "../services/sample.js";
import { enabledProviders } from "../auth/oidc.js";
import { SKILLS } from "../agents/templates.js";

/** Turn query-string values into numbers/booleans where the op's schema expects them. */
function coerceQuery(q: Record<string, string>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(q)) {
    if (v === "true" || v === "false") out[k] = v === "true";
    else if (/^-?\d+(\.\d+)?$/.test(v) && !/^0\d/.test(v)) out[k] = Number(v);
    else out[k] = v;
  }
  return out;
}

export async function apiRoutes(app: FastifyInstance) {
  // ---------------------------------------------------------------- operations as REST (/api/v1)
  for (const op of listOps()) {
    if (!op.rest) continue;
    app.route({
      method: op.rest.method,
      url: `/api/v1${op.rest.path}`,
      handler: async (req: FastifyRequest, reply: FastifyReply) => {
        const ctx = requireCtx(req, { allowApiKey: true });
        if (ctx.auth.apiKey && op.access === "write" && !ctx.auth.apiKey.scopes.includes("write")) throw new HttpError(403, "This API key is read-only.", "read_only_key");
        const input = { ...(op.rest!.method === "GET" || op.rest!.method === "DELETE" ? coerceQuery(req.query as any) : ((req.body as object) ?? {})), ...(req.params as object) };
        const result = await executeOp(op.name, input, ctx);
        if (result && typeof result === "object" && (result as any).status === "awaiting_approval") reply.code(202);
        return result ?? { ok: true };
      },
    });
  }

  // ---------------------------------------------------------------- bootstrap for the web app
  app.get("/api/app/bootstrap", async (req) => {
    const auth = authOf(req);
    if (!auth.user) throw new HttpError(401, "Please sign in.", "unauthenticated");
    const wsId = auth.workspaceId;
    const ws = wsId ? one<any>("SELECT * FROM workspaces WHERE id = ?", wsId) : null;
    const settings = ws ? parseJson<any>(ws.settings, {}) : {};
    if (settings.smtp?.pass_enc) settings.smtp = { ...settings.smtp, pass_enc: undefined, has_password: true };
    const keys = wsId ? all<{ provider: string; hint: string; created_at: string }>("SELECT provider, hint, created_at FROM provider_keys WHERE workspace_id = ?", wsId) : [];
    return {
      app: { name: config.brand.name, tagline: config.brand.tagline, base_url: config.baseUrl, billing_enabled: config.billing.enabled, local: config.local.enabled, work_dir: config.local.enabled ? config.local.workDir : null, engines_ready: Object.fromEntries(engineReady), push_public_key: pushEnabled() ? config.push.publicKey : null, platform_keys: { anthropic: !!config.ai.anthropicKey, openai: !!config.ai.openaiKey } },
      user: publicUser(auth.user),
      role: auth.role,
      memberships: memberships(auth.user.id).map((m) => ({ ...m, brand: parseJson(m.brand, {}) })),
      workspace: ws
        ? {
            id: ws.id,
            name: ws.name,
            slug: ws.slug,
            profile: parseJson(ws.profile, {}),
            brand: parseJson(ws.brand, {}),
            settings,
            plan: ws.plan,
            subscription_status: ws.subscription_status,
            trial_ends_at: ws.trial_ends_at,
            locked: config.billing.enabled ? isLocked(ws) : false,
            onboarded: !!ws.onboarded,
          }
        : null,
      keys,
      models: MODELS,
      approval_categories: APPROVAL_CATEGORIES,
      email_configured: wsId ? emailConfigured(wsId) : false,
      library: libraryAvailable() ? libraryStats() : null,
      providers: enabledProviders(),
      overview: wsId ? overview(wsId) : null,
    };
  });

  // ---------------------------------------------------------------- workspace settings
  const workspacePatch = z.object({
    name: z.string().min(1).max(100).optional(),
    profile: z.record(z.string(), z.string().max(4000)).optional(),
    brand: z.object({ app_name: z.string().max(40).optional(), tagline: z.string().max(120).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), monogram: z.string().max(3).optional() }).optional(),
    settings: z
      .object({
        timezone: z.string().max(60).optional(),
        currency: z.string().length(3).optional(),
        approvals: z.record(z.string(), z.enum(["ask", "auto"])).optional(),
        monthly_budget_usd: z.number().min(0).max(100000).nullable().optional(),
        web_search: z.boolean().optional(),
        smtp: z.object({ host: z.string().max(200), port: z.number().int(), secure: z.boolean(), user: z.string().max(200), pass: z.string().max(500).optional(), from: z.string().max(200) }).nullable().optional(),
      })
      .optional(),
  });
  app.patch("/api/app/workspace", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false, allowLocked: true });
    const b = workspacePatch.parse(req.body);
    const ws = one<any>("SELECT * FROM workspaces WHERE id = ?", ctx.workspaceId);
    const settings = { ...parseJson<any>(ws.settings, {}) };
    if (b.settings) {
      const { smtp, approvals, ...rest } = b.settings;
      Object.assign(settings, rest);
      if (approvals) settings.approvals = { ...settings.approvals, ...approvals };
      if (smtp === null) delete settings.smtp;
      else if (smtp) {
        const { pass, ...s } = smtp;
        settings.smtp = { ...s, pass_enc: pass ? encrypt(pass) : settings.smtp?.pass_enc };
      }
    }
    update("workspaces", ctx.workspaceId, {
      name: b.name,
      profile: b.profile ? { ...parseJson(ws.profile, {}), ...b.profile } : undefined,
      brand: b.brand ? { ...parseJson(ws.brand, {}), ...b.brand } : undefined,
      settings,
    });
    logActivity(ctx.workspaceId, ctx.actor, "workspace.updated");
    return { ok: true };
  });

  app.post("/api/app/email/test", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    const user = authOf(req).user!;
    return sendMail(ctx.workspaceId, { to: user.email, subject: `Test email from ${config.brand.name}`, text: "If you can read this, email sending works." });
  });

  app.post("/api/app/workspaces", async (req, reply) => {
    const auth = authOf(req);
    if (!auth.user) throw new HttpError(401, "Please sign in.");
    if (req.headers["x-bureau-csrf"] !== "1") throw new HttpError(403, "Missing request header.", "csrf");
    const { name } = z.object({ name: z.string().min(1).max(100) }).parse(req.body);
    const wid = createWorkspaceFor(auth.user.id, name);
    reply.setCookie(WS_COOKIE, wid, { path: "/", sameSite: "lax" });
    return { id: wid };
  });
  app.post("/api/app/workspaces/switch", async (req, reply) => {
    const auth = authOf(req);
    if (!auth.user) throw new HttpError(401, "Please sign in.");
    const { id: wid } = z.object({ id: z.string() }).parse(req.body);
    if (!one("SELECT 1 FROM memberships WHERE workspace_id = ? AND user_id = ?", wid, auth.user.id)) throw notFound("No such workspace");
    reply.setCookie(WS_COOKIE, wid, { path: "/", sameSite: "lax" });
    return { ok: true };
  });

  // ---------------------------------------------------------------- AI model keys
  app.put<{ Params: { provider: string } }>("/api/app/keys/:provider", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false, allowLocked: true });
    const provider = z.enum(["anthropic", "openai"]).parse(req.params.provider);
    const { key, skip_test } = z.object({ key: z.string().min(10).max(500), skip_test: z.boolean().optional() }).parse(req.body);
    const trimmed = key.trim();
    if (!skip_test && !config.isTest) {
      const t = await testKey(provider, trimmed);
      if (!t.ok) throw badRequest(t.message);
    }
    run("DELETE FROM provider_keys WHERE workspace_id = ? AND provider = ?", ctx.workspaceId, provider);
    insert("provider_keys", { workspace_id: ctx.workspaceId, provider, secret: encrypt(trimmed), hint: `${trimmed.slice(0, 7)}…${trimmed.slice(-4)}`, created_at: now() });
    // agents follow the key if they were on a provider without one
    const other = provider === "anthropic" ? "openai" : "anthropic";
    if (!one("SELECT 1 FROM provider_keys WHERE workspace_id = ? AND provider = ?", ctx.workspaceId, other)) {
      const model = provider === "anthropic" ? "claude-opus-5-6" : "gpt-6.2-sol";
      run("UPDATE agents SET provider = ?, model = ? WHERE workspace_id = ? AND provider = ?", provider, model, ctx.workspaceId, other);
    }
    logActivity(ctx.workspaceId, ctx.actor, "keys.saved", undefined, { provider });
    // jobs that were blocked for lack of a key can go
    run("UPDATE jobs SET status = 'queued', error = NULL WHERE workspace_id = ? AND status = 'blocked' AND error LIKE 'No AI model%'", ctx.workspaceId);
    return { ok: true };
  });
  app.delete<{ Params: { provider: string } }>("/api/app/keys/:provider", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false, allowLocked: true });
    run("DELETE FROM provider_keys WHERE workspace_id = ? AND provider = ?", ctx.workspaceId, req.params.provider);
    return { ok: true };
  });

  // ---------------------------------------------------------------- API keys
  app.get("/api/app/api-keys", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    return all("SELECT id, name, prefix, scopes, last_used_at, revoked_at, created_at FROM api_keys WHERE workspace_id = ? ORDER BY created_at DESC", ctx.workspaceId);
  });
  app.post("/api/app/api-keys", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    const b = z.object({ name: z.string().min(1).max(80), scopes: z.array(z.enum(["read", "write"])).min(1).optional() }).parse(req.body);
    const raw = `bk_${token(30)}`;
    const kid = id("key");
    insert("api_keys", { id: kid, workspace_id: ctx.workspaceId, name: b.name, prefix: raw.slice(0, 10), key_hash: sha256(raw), scopes: (b.scopes ?? ["read", "write"]).join(","), created_by: ctx.actor.id, created_at: now() });
    logActivity(ctx.workspaceId, ctx.actor, "api_key.created", { type: "api_key", id: kid });
    return { id: kid, key: raw, note: "Copy this key now. It won't be shown again." };
  });
  app.delete<{ Params: { id: string } }>("/api/app/api-keys/:id", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    run("UPDATE api_keys SET revoked_at = ? WHERE id = ? AND workspace_id = ?", now(), req.params.id, ctx.workspaceId);
    return { ok: true };
  });

  // ---------------------------------------------------------------- webhooks
  app.get("/api/app/webhooks", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    return all("SELECT id, url, events, active, last_status, last_attempt_at, created_at FROM webhooks WHERE workspace_id = ?", ctx.workspaceId);
  });
  app.post("/api/app/webhooks", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    const b = z.object({ url: z.string().url().startsWith("http"), events: z.string().max(500).optional() }).parse(req.body);
    const wid = id("whk");
    const secret = `whsec_${token(24)}`;
    insert("webhooks", { id: wid, workspace_id: ctx.workspaceId, url: b.url, events: b.events || "*", secret, created_at: now() });
    return { id: wid, secret, note: "Use this secret to check the X-Bureau-Signature header." };
  });
  app.delete<{ Params: { id: string } }>("/api/app/webhooks/:id", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    run("DELETE FROM webhooks WHERE id = ? AND workspace_id = ?", req.params.id, ctx.workspaceId);
    return { ok: true };
  });

  // ---------------------------------------------------------------- members & invites
  app.get("/api/app/members", async (req) => {
    const ctx = requireCtx(req, { allowApiKey: false });
    return {
      members: all("SELECT u.id, u.name, u.email, u.avatar_url, m.role, m.created_at FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? ORDER BY m.created_at", ctx.workspaceId),
      invites: all("SELECT id, email, role, expires_at, created_at FROM invites WHERE workspace_id = ? AND accepted_at IS NULL AND expires_at > ?", ctx.workspaceId, now()),
    };
  });
  app.post("/api/app/invites", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    const b = z.object({ email: z.string().email(), role: z.enum(["admin", "member", "viewer"]) }).parse(req.body);
    const t = token(24);
    const iid = id("inv");
    insert("invites", { id: iid, workspace_id: ctx.workspaceId, email: b.email.toLowerCase(), role: b.role, token_hash: sha256(t), invited_by: ctx.actor.id, expires_at: addDays(new Date(), 7), created_at: now() });
    const ws = one<any>("SELECT name FROM workspaces WHERE id = ?", ctx.workspaceId);
    const link = `${config.baseUrl}/invite/${t}`;
    const mail = await sendMail(null, { to: b.email, subject: `You're invited to ${ws.name} on ${config.brand.name}`, text: `${ctx.actor.name} invited you to join ${ws.name} on ${config.brand.name}.\n\nAccept here (valid for 7 days):\n${link}` });
    return { id: iid, link, email: mail.status };
  });
  app.delete<{ Params: { id: string } }>("/api/app/invites/:id", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    run("DELETE FROM invites WHERE id = ? AND workspace_id = ?", req.params.id, ctx.workspaceId);
    return { ok: true };
  });
  app.patch<{ Params: { userId: string } }>("/api/app/members/:userId", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    const { role } = z.object({ role: z.enum(["owner", "admin", "member", "viewer"]) }).parse(req.body);
    if (role === "owner" && ctx.role !== "owner") throw new HttpError(403, "Only the owner can make someone an owner.");
    const target = one<{ role: string }>("SELECT role FROM memberships WHERE workspace_id = ? AND user_id = ?", ctx.workspaceId, req.params.userId);
    if (!target) throw notFound("Not a member");
    if (target.role === "owner" && one<{ n: number }>("SELECT COUNT(*) n FROM memberships WHERE workspace_id = ? AND role = 'owner'", ctx.workspaceId)!.n <= 1 && role !== "owner") throw badRequest("A workspace needs at least one owner.");
    run("UPDATE memberships SET role = ? WHERE workspace_id = ? AND user_id = ?", role, ctx.workspaceId, req.params.userId);
    return { ok: true };
  });
  app.delete<{ Params: { userId: string } }>("/api/app/members/:userId", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    const target = one<{ role: string }>("SELECT role FROM memberships WHERE workspace_id = ? AND user_id = ?", ctx.workspaceId, req.params.userId);
    if (target?.role === "owner") throw badRequest("Owners can't be removed. Change their role first.");
    run("DELETE FROM memberships WHERE workspace_id = ? AND user_id = ?", ctx.workspaceId, req.params.userId);
    return { ok: true };
  });

  // ---------------------------------------------------------------- chat with the CEO (or any manager)
  app.get<{ Querystring: { agent_id?: string } }>("/api/app/conversations", async (req) => {
    const ctx = requireCtx(req);
    const agentId = req.query.agent_id;
    return all(
      `SELECT c.*, (SELECT content FROM messages m WHERE m.conversation_id = c.id AND m.role IN ('user','assistant') ORDER BY created_at DESC LIMIT 1) AS last_message FROM conversations c WHERE c.workspace_id = ? ${agentId ? "AND c.agent_id = ?" : ""} ORDER BY c.updated_at DESC LIMIT 50`,
      ...(agentId ? [ctx.workspaceId, agentId] : [ctx.workspaceId]),
    );
  });
  app.get<{ Params: { id: string } }>("/api/app/conversations/:id/messages", async (req) => {
    const ctx = requireCtx(req);
    const conv = one<any>("SELECT * FROM conversations WHERE id = ? AND workspace_id = ?", req.params.id, ctx.workspaceId);
    if (!conv) throw notFound("No such conversation");
    const msgs = all<any>("SELECT m.*, u.name AS author_name FROM messages m LEFT JOIN users u ON u.id = m.author_id WHERE conversation_id = ? ORDER BY m.created_at", conv.id).map((m) => ({ ...m, meta: parseJson(m.meta, {}) }));
    const active = all("SELECT j.id, j.title, j.status, a.name AS agent_name, a.color AS agent_color FROM jobs j JOIN agents a ON a.id = j.agent_id WHERE j.conversation_id = ? AND j.status IN ('queued','running','waiting','blocked')", conv.id);
    // What the team is doing right now, including workers started by managers: shown live under the chat.
    const live = active.length
      ? all<any>(
          `WITH RECURSIVE t(id) AS (SELECT id FROM jobs WHERE conversation_id = ? AND status IN ('queued','running','waiting','blocked')
             UNION SELECT j.id FROM jobs j JOIN t ON j.parent_job_id = t.id)
           SELECT s.kind, s.name, s.detail, s.created_at, a.name AS agent, j.status AS job_status FROM job_steps s JOIN jobs j ON j.id = s.job_id JOIN agents a ON a.id = j.agent_id
           WHERE s.job_id IN (SELECT id FROM t) ORDER BY s.created_at DESC LIMIT 14`,
          conv.id,
        ).reverse()
      : [];
    return { conversation: conv, messages: msgs, active_jobs: active, live };
  });
  app.post("/api/app/chat", async (req) => {
    const ctx = requireCtx(req, { allowApiKey: false });
    if (ctx.role === "viewer") throw new HttpError(403, "Viewers can't give the team work.");
    const b = z.object({ text: z.string().min(1).max(20000), agent_id: z.string().optional(), conversation_id: z.string().optional() }).parse(req.body);
    let agentId = b.agent_id;
    if (b.conversation_id) {
      const conv = one<{ agent_id: string }>("SELECT agent_id FROM conversations WHERE id = ? AND workspace_id = ?", b.conversation_id, ctx.workspaceId);
      if (!conv) throw notFound("No such conversation");
      agentId = conv.agent_id;
    }
    if (b.text.trim().startsWith("/")) {
      const handled = await handleCommand({ workspaceId: ctx.workspaceId, userId: ctx.actor.id!, userName: ctx.actor.name ?? "The owner", conversationId: b.conversation_id, text: b.text, ctx });
      if (handled) return { conversationId: handled.conversationId, command: handled.command };
    }
    if (!agentId) agentId = one<{ id: string }>("SELECT id FROM agents WHERE workspace_id = ? AND kind = 'ceo'", ctx.workspaceId)?.id;
    if (!agentId) throw badRequest("Set up your team first.");
    return sendToAgent({ workspaceId: ctx.workspaceId, agentId, conversationId: b.conversation_id, userId: ctx.actor.id!, text: b.text });
  });

  // ---------------------------------------------------------------- usage, scorecards, activity
  app.get<{ Querystring: { days?: string } }>("/api/app/usage", async (req) => {
    const ctx = requireCtx(req);
    const days = Math.min(Math.max(Number(req.query.days ?? 30), 1), 365);
    const since = new Date(Date.now() - days * 86400000).toISOString();
    return {
      month_spend: monthSpend(ctx.workspaceId),
      budget: budgetFor(ctx.workspaceId),
      by_day: all("SELECT substr(created_at,1,10) AS day, SUM(cost_usd) cost, SUM(input_tokens) input, SUM(output_tokens) output FROM usage WHERE workspace_id = ? AND created_at >= ? GROUP BY day ORDER BY day", ctx.workspaceId, since),
      by_agent: all(
        "SELECT a.id, a.name, a.color, COALESCE(p.name, a.name) AS team, SUM(u.cost_usd) cost, SUM(u.input_tokens) input, SUM(u.output_tokens) output, COUNT(DISTINCT u.job_id) jobs FROM usage u JOIN agents a ON a.id = u.agent_id LEFT JOIN agents p ON p.id = a.parent_id AND a.kind = 'worker' WHERE u.workspace_id = ? AND u.created_at >= ? GROUP BY a.id ORDER BY cost DESC",
        ctx.workspaceId,
        since,
      ),
      by_model: all("SELECT provider, model, key_source, SUM(cost_usd) cost, SUM(input_tokens) input, SUM(output_tokens) output, SUM(cache_read_tokens) cache_read, COUNT(*) calls FROM usage WHERE workspace_id = ? AND created_at >= ? GROUP BY provider, model, key_source ORDER BY cost DESC", ctx.workspaceId, since),
      today: one("SELECT COALESCE(SUM(cost_usd),0) cost, COUNT(DISTINCT job_id) jobs, COALESCE(SUM(input_tokens+output_tokens),0) tokens FROM usage WHERE workspace_id = ? AND created_at >= ?", ctx.workspaceId, new Date().toISOString().slice(0, 10)),
    };
  });

  app.get("/api/app/scorecards", async (req) => {
    const ctx = requireCtx(req);
    const managers = all<AgentRow>("SELECT * FROM agents WHERE workspace_id = ? AND kind IN ('ceo','manager') AND active = 1 ORDER BY sort", ctx.workspaceId);
    const weeks: string[] = [];
    for (let i = 7; i >= 0; i--) weeks.push(new Date(Date.now() - i * 7 * 86400000).toISOString().slice(0, 10));
    return managers.map((m) => {
      const team = [m.id, ...all<{ id: string }>("SELECT id FROM agents WHERE parent_id = ? AND kind = 'worker'", m.id).map((r) => r.id)];
      const ph = team.map(() => "?").join(",");
      const perWeek = weeks.map((start, i) => {
        const end = weeks[i + 1] ?? new Date(Date.now() + 86400000).toISOString().slice(0, 10);
        return one<{ n: number }>(`SELECT COUNT(*) n FROM jobs WHERE agent_id IN (${ph}) AND status = 'done' AND finished_at >= ? AND finished_at < ?`, ...team, start, end)!.n;
      });
      const week = new Date(Date.now() - 7 * 86400000).toISOString();
      const stats = one<any>(
        `SELECT COUNT(*) total, SUM(status='done') done, SUM(status='failed') failed, AVG(revisions) revisions, COALESCE(SUM(cost_usd),0) cost FROM jobs WHERE agent_id IN (${ph}) AND created_at >= ?`,
        ...team,
        week,
      );
      const asked = one<{ n: number }>("SELECT COUNT(*) n FROM questions WHERE agent_id IN (" + ph + ") AND created_at >= ?", ...team, week)!.n;
      const metrics = all<any>(
        `SELECT key, label, unit, SUM(value) value FROM metrics WHERE agent_id IN (${ph}) AND recorded_for >= date('now','-7 days') GROUP BY key ORDER BY value DESC LIMIT 4`,
        ...team,
      );
      return { agent: { id: m.id, name: m.name, title: m.title, area: m.area, color: m.color, kind: m.kind }, weeks, jobs_per_week: perWeek, week: { ...stats, questions: asked }, metrics };
    });
  });

  app.get<{ Querystring: { limit?: string } }>("/api/app/activity", async (req) => {
    const ctx = requireCtx(req);
    return all<any>("SELECT * FROM activity WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?", ctx.workspaceId, Math.min(Number(req.query.limit ?? 50), 200)).map((r) => ({ ...r, detail: parseJson(r.detail, {}) }));
  });

  // ---------------------------------------------------------------- onboarding
  const profileSchema = z.object({
    business_name: z.string().min(1).max(100),
    what_you_sell: z.string().min(1).max(4000),
    customers: z.string().max(4000).optional(),
    week_eaters: z.string().max(4000).optional(),
    website: z.string().max(300).optional(),
    voice: z.string().max(2000).optional(),
    location: z.string().max(200).optional(),
    goals: z.string().max(2000).optional(),
  });
  app.post("/api/app/onboarding/design", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false, allowLocked: true });
    const p = profileSchema.parse((req.body as any)?.profile);
    return designTeam(ctx.workspaceId, p as BusinessProfile);
  });
  app.post("/api/app/onboarding/apply", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false, allowLocked: true });
    const b = z
      .object({
        profile: profileSchema,
        plan: z.object({
          app_name: z.string().max(40),
          tagline: z.string().max(200),
          brand_color: z.string(),
          ceo_name: z.string().max(30),
          managers: z.array(z.object({ area: z.string(), name: z.string().max(30), title: z.string().max(80), focus: z.string().max(400) })).min(1).max(6),
          knowledge: z.array(z.object({ title: z.string(), body: z.string() })).max(12),
          first_brief: z.string().max(3000),
          routines: z.array(z.string()),
          designed_by: z.enum(["ai", "template"]),
        }),
        routines: z.array(z.string()).max(10),
        timezone: z.string().max(60).optional(),
        currency: z.string().length(3).optional(),
        start: z.boolean().optional(),
      })
      .parse(req.body);
    if (b.timezone || b.currency) {
      const s = wsSettings(ctx.workspaceId);
      update("workspaces", ctx.workspaceId, { settings: { ...s, timezone: b.timezone ?? s.timezone, currency: b.currency ?? s.currency } });
    }
    const result = applyTeamPlan(ctx.workspaceId, b.profile as BusinessProfile, b.plan, { routines: b.routines });
    let conversation_id: string | null = null;
    if (b.start) conversation_id = sendToAgent({ workspaceId: ctx.workspaceId, agentId: result.ceo_id, userId: ctx.actor.id!, text: b.plan.first_brief }).conversationId;
    logActivity(ctx.workspaceId, ctx.actor, "workspace.onboarded");
    return { ...result, conversation_id };
  });

  app.post("/api/app/sample-data", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    return loadSampleData(ctx.workspaceId);
  });
  app.delete("/api/app/sample-data", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin", allowApiKey: false });
    return removeSampleData(ctx.workspaceId);
  });

  app.get("/api/app/skill-templates", async () => SKILLS.map((s) => ({ slug: s.slug, name: s.name, area: s.area, summary: s.summary, schedule: s.schedule ?? null })));

  // ---------------------------------------------------------------- live updates (Server-Sent Events)
  app.get("/api/app/stream", async (req, reply) => {
    const ctx = requireCtx(req, { allowApiKey: false });
    reply.raw.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" });
    reply.raw.write(`event: ready\ndata: {}\n\n`);
    const onEvent = (ev: BusEvent) => {
      if (ev.workspaceId !== ctx.workspaceId) return;
      reply.raw.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev.data ?? {})}\n\n`);
    };
    bus.on("event", onEvent);
    const ping = setInterval(() => reply.raw.write(`: ping\n\n`), 25000);
    req.raw.on("close", () => {
      clearInterval(ping);
      bus.off("event", onEvent);
    });
    return reply;
  });

  app.post("/api/app/push/subscribe", async (req) => {
    const ctx = requireCtx(req, { allowApiKey: false });
    const b = z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }).parse(req.body);
    run("DELETE FROM push_subscriptions WHERE endpoint = ?", b.endpoint);
    insert("push_subscriptions", { id: id("push"), user_id: ctx.actor.id, workspace_id: ctx.workspaceId, endpoint: b.endpoint, keys: b.keys, created_at: now() });
    return { ok: true };
  });

  // ---------------------------------------------------------------- public: invoice / quote pages and website forms
  app.get<{ Params: { kind: string; token: string } }>("/api/public/doc/:kind/:token", async (req) => {
    const inv = one<any>("SELECT * FROM invoices WHERE public_token = ? AND kind = ?", req.params.token, req.params.kind);
    if (!inv || inv.status === "draft") throw notFound("This document isn't available.");
    const ws = one<any>("SELECT name, brand, profile FROM workspaces WHERE id = ?", inv.workspace_id);
    const contact = inv.contact_id ? one<any>("SELECT name, company, email FROM contacts WHERE id = ?", inv.contact_id) : null;
    const { invoiceStatus } = await import("../ops/business.js");
    return {
      business: { name: ws.name, brand: parseJson(ws.brand, {}), website: parseJson<any>(ws.profile, {}).website ?? null },
      contact,
      doc: { kind: inv.kind, number: inv.number, status: invoiceStatus(inv), currency: inv.currency, items: parseJson(inv.items, []), subtotal: inv.subtotal, tax_rate: inv.tax_rate, tax: inv.tax, total: inv.total, amount_paid: inv.amount_paid, deposit_amount: inv.deposit_amount, deposit_paid: !!inv.deposit_paid, issue_date: inv.issue_date, due_date: inv.due_date, notes: inv.notes, payment_link: inv.payment_link },
    };
  });
  app.post<{ Params: { token: string; decision: string } }>("/api/public/doc/quote/:token/:decision", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req) => {
    const inv = one<any>("SELECT * FROM invoices WHERE public_token = ? AND kind = 'quote'", req.params.token);
    if (!inv || inv.status !== "sent") throw badRequest("This quote can't be changed now.");
    const status = req.params.decision === "accept" ? "accepted" : req.params.decision === "decline" ? "declined" : null;
    if (!status) throw badRequest("Unknown decision");
    update("invoices", inv.id, { status, updated_at: now() });
    logActivity(inv.workspace_id, { type: "system", name: "Client" }, `quote.${status}`, { type: "invoice", id: inv.id });
    const { emit } = await import("../services/events.js");
    emit(inv.workspace_id, `quote.${status}`, { id: inv.id });
    return { status };
  });
  app.post<{ Params: { slug: string } }>("/api/public/forms/:slug", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req) => {
    const ws = one<any>("SELECT id FROM workspaces WHERE slug = ?", req.params.slug);
    if (!ws) throw notFound("Form not found");
    const b = z.object({ name: z.string().max(200).optional(), email: z.string().email(), phone: z.string().max(60).optional(), message: z.string().min(1).max(10000), website: z.string().max(0).optional() }).parse(req.body);
    createInboxMessage(ws.id, { channel: "form", from_name: b.name, from_email: b.email, subject: "Website enquiry", body: b.phone ? `${b.message}\n\nPhone: ${b.phone}` : b.message });
    return { ok: true, message: "Thanks, we'll be in touch soon." };
  });
  /** Inbound email (point your email provider's inbound webhook here: Postmark, Mailgun, SendGrid, Cloudflare Email Workers). */
  app.post<{ Params: { token: string } }>("/api/inbound/email/:token", async (req) => {
    const rows = all<{ id: string; settings: string }>("SELECT id, settings FROM workspaces");
    const ws = rows.find((r) => parseJson<any>(r.settings, {}).inbound_token === req.params.token);
    if (!ws) throw notFound("Unknown inbound address");
    const b = (req.body ?? {}) as Record<string, any>;
    const fromRaw: string = b.From ?? b.from ?? b.sender ?? "";
    const email = (fromRaw.match(/<([^>]+)>/)?.[1] ?? fromRaw).trim();
    const name = fromRaw.includes("<") ? fromRaw.split("<")[0].replace(/"/g, "").trim() : undefined;
    const subject = b.Subject ?? b.subject ?? "";
    const text = b.TextBody ?? b["stripped-text"] ?? b["body-plain"] ?? b.text ?? b.plain ?? "";
    if (!text) throw badRequest("No message body");
    createInboxMessage(ws.id, { channel: "email", from_email: /@/.test(email) ? email : undefined, from_name: name, subject: truncate(String(subject), 300), body: String(text).slice(0, 50000) });
    return { ok: true };
  });
}
