import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateKeyPair, exportJWK, SignJWT } from "jose";

// ---- environment for an isolated test server (set before importing the app)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bureau-test-"));
process.env.NODE_ENV = "test";
process.env.DATA_DIR = dir;
process.env.BASE_URL = "http://localhost:3999";
process.env.AI_FORCE_PROVIDER = "mock";
process.env.CONTENT_LIBRARY_DIR = path.resolve("vendor/content-creation");
process.env.SUPERADMIN_EMAILS = "owner@example.com";

// a tiny fake OpenID provider for "Sign in with Claude"
const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "test-key", alg: "RS256", use: "sig" };
let lastTokenRequest: { body: string; auth?: string } | null = null;
let nextClaims: Record<string, unknown> = {};
const idp = http.createServer(async (req, res) => {
  if (req.url === "/jwks.json") return res.end(JSON.stringify({ keys: [jwk] }));
  if (req.url === "/token" && req.method === "POST") {
    let body = "";
    for await (const c of req) body += c;
    lastTokenRequest = { body, auth: req.headers.authorization };
    const id_token = await new SignJWT(nextClaims).setProtectedHeader({ alg: "RS256", kid: "test-key" }).setIssuer("https://identity.anthropic.com/users").setAudience("claude-test-client").setIssuedAt().setExpirationTime("10m").sign(privateKey);
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ access_token: "x", token_type: "Bearer", expires_in: 3600, id_token }));
  }
  res.statusCode = 404;
  res.end();
});
await new Promise<void>((r) => idp.listen(0, r));
const idpPort = (idp.address() as any).port;
process.env.CLAUDE_CLIENT_ID = "claude-test-client";
process.env.CLAUDE_CLIENT_SECRET = "claude-test-secret";
process.env.CLAUDE_OIDC_ISSUER = "https://identity.anthropic.com/users";
process.env.CLAUDE_OIDC_AUTHORIZE_URL = `http://127.0.0.1:${idpPort}/authorize`;
process.env.CLAUDE_OIDC_TOKEN_URL = `http://127.0.0.1:${idpPort}/token`;
process.env.CLAUDE_OIDC_JWKS_URL = `http://127.0.0.1:${idpPort}/jwks.json`;

const { buildApp } = await import("../server/app.js");
const { db, one, all } = await import("../server/db.js");
const { seedBuiltinSkills } = await import("../server/agents/builder.js");
const { importLibrary } = await import("../server/content/library.js");
const { setMockProvider } = await import("../server/agents/providers.js");
const { drain } = await import("../server/agents/runtime.js");
const { handleStripeEvent } = await import("../server/routes/billing.js");

let app: Awaited<ReturnType<typeof buildApp>>;
let cookie = "";
let apiKey = "";
let readKey = "";

const H = () => ({ cookie, "x-bureau-csrf": "1" });
async function call(method: string, url: string, payload?: unknown, headers: Record<string, string> = H()) {
  const res = await app.inject({ method: method as any, url, payload: payload as any, headers });
  const sc = res.headers["set-cookie"];
  if (sc) {
    const list = Array.isArray(sc) ? sc : [sc];
    const map = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c]));
    for (const c of list) map.set(c.split("=")[0], c.split(";")[0]);
    cookie = [...map.values()].join("; ");
  }
  let json: any = null;
  try {
    json = res.json();
  } catch {}
  return { status: res.statusCode, json, res };
}

before(async () => {
  db();
  seedBuiltinSkills();
  importLibrary();
  app = await buildApp();
});
after(async () => {
  await app.close();
  idp.close();
});

test("sign up, session and CSRF protection", async () => {
  const r = await call("POST", "/auth/signup", { name: "Maya Owner", email: "owner@example.com", password: "correct horse", business: "Bloom Studio" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const me = await call("GET", "/auth/me");
  assert.equal(me.json.user.email, "owner@example.com");
  assert.equal(me.json.role, "owner");
  assert.equal(me.json.user.is_superadmin, true);
  // writes without the CSRF header are refused
  const noCsrf = await call("POST", "/api/v1/contacts", { name: "X" }, { cookie });
  assert.equal(noCsrf.status, 403);
  // wrong password
  const bad = await call("POST", "/auth/login", { email: "owner@example.com", password: "nope" }, {});
  assert.equal(bad.status, 401);
});

test("onboarding designs and builds the team (template mode)", async () => {
  const profile = { business_name: "Bloom Studio", what_you_sell: "Wedding florals and event design", customers: "Couples and planners", week_eaters: "Enquiries and deposits" };
  const design = await call("POST", "/api/app/onboarding/design", { profile });
  assert.equal(design.status, 200, JSON.stringify(design.json));
  assert.ok(design.json.managers.length >= 3);
  const apply = await call("POST", "/api/app/onboarding/apply", { profile, plan: design.json, routines: ["weekly-plan", "chase-deposits"], timezone: "Asia/Kolkata" });
  assert.equal(apply.status, 200, JSON.stringify(apply.json));
  const team = await call("GET", "/api/v1/team");
  assert.ok(team.json.find((a: any) => a.kind === "ceo"));
  assert.ok(team.json.filter((a: any) => a.kind === "manager").length >= 3);
  const routines = await call("GET", "/api/v1/schedules");
  assert.equal(routines.json.length, 2);
  const boot = await call("GET", "/api/app/bootstrap");
  assert.equal(boot.json.workspace.onboarded, true);
  assert.ok(boot.json.workspace.brand.app_name);
});

test("CRM, invoices, quotes and the public client page", async () => {
  const c = await call("POST", "/api/v1/contacts", { name: "Priya Raman", email: "priya@example.com", kind: "customer" });
  assert.equal(c.status, 200);
  const inv = await call("POST", "/api/v1/invoices", { contact_id: c.json.id, items: [{ description: "Design", quantity: 2, unit_price: 500 }], tax_rate: 10, deposit_amount: 300, due_date: "2020-01-01" });
  assert.equal(inv.status, 200, JSON.stringify(inv.json));
  assert.equal(inv.json.total, 1100);
  assert.equal(inv.json.number, "INV-0001");
  // the owner in the UI sends directly (no approval card); email isn't configured so it's recorded as not sent
  const sent = await call("POST", `/api/v1/invoices/${inv.json.id}/send`, {});
  assert.equal(sent.status, 200, JSON.stringify(sent.json));
  assert.equal(sent.json.email.status, "not_sent");
  assert.equal(sent.json.invoice.status, "overdue"); // due date in the past
  const pay = await call("POST", `/api/v1/invoices/${inv.json.id}/payments`, { deposit: true });
  assert.equal(pay.json.deposit_paid, 1);
  assert.equal(pay.json.status, "overdue"); // part-paid and past its due date
  // quote accepted by the client from the public link
  const q = await call("POST", "/api/v1/invoices", { kind: "quote", contact_id: c.json.id, items: [{ description: "Spring campaign", quantity: 1, unit_price: 2800 }] });
  await call("POST", `/api/v1/invoices/${q.json.id}/send`, {});
  const token = q.json.public_token;
  const pub = await call("GET", `/api/public/doc/quote/${token}`, undefined, {});
  assert.equal(pub.json.doc.total, 2800);
  const accept = await call("POST", `/api/public/doc/quote/${token}/accept`, {}, {});
  assert.equal(accept.json.status, "accepted");
  const ov = await call("GET", "/api/v1/overview");
  assert.equal(ov.json.money.outstanding, 800);
});

test("website form and inbound email create leads in the inbox", async () => {
  const boot = await call("GET", "/api/app/bootstrap");
  const slug = boot.json.workspace.slug;
  const form = await call("POST", `/api/public/forms/${slug}`, { name: "Mei", email: "mei@example.com", message: "Do you do Saturdays?" }, {});
  assert.equal(form.status, 200, JSON.stringify(form.json));
  const tok = boot.json.workspace.settings.inbound_token;
  const mail = await call("POST", `/api/inbound/email/${tok}`, { From: "Dan <dan@example.com>", Subject: "Invoice", TextBody: "Can you resend it?" }, {});
  assert.equal(mail.status, 200);
  const inbox = await call("GET", "/api/v1/inbox?status=new");
  assert.equal(inbox.json.length, 2);
  const leads = await call("GET", "/api/v1/contacts?kind=lead");
  assert.ok(leads.json.some((c: any) => c.email === "mei@example.com"));
});

test("API keys, approval policy and the MCP server", async () => {
  const k = await call("POST", "/api/app/api-keys", { name: "Agent" });
  apiKey = k.json.key;
  const rk = await call("POST", "/api/app/api-keys", { name: "Read", scopes: ["read"] });
  readKey = rk.json.key;
  const auth = { authorization: `Bearer ${apiKey}` };
  // REST with an API key
  const list = await call("GET", "/api/v1/contacts", undefined, auth);
  assert.equal(list.status, 200);
  // a risky action from an API key becomes an approval card (202)
  const send = await call("POST", "/api/v1/email", { to: "someone@example.com", subject: "Hi", body: "Hello" }, auth);
  assert.equal(send.status, 202);
  assert.equal(send.json.status, "awaiting_approval");
  // API keys can't approve their own actions
  const selfApprove = await call("POST", `/api/v1/questions/${send.json.question_id}/answer`, { option: "approve" }, auth);
  assert.equal(selfApprove.status, 403);
  // the owner approves in the app and it runs
  const ok = await call("POST", `/api/v1/questions/${send.json.question_id}/answer`, { option: "approve" });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.result.status, "not_sent"); // SMTP not set in tests, recorded in outbox
  // read-only key can't write
  const ro = await call("POST", "/api/v1/contacts", { name: "Nope" }, { authorization: `Bearer ${readKey}` });
  assert.equal(ro.status, 403);

  // MCP: initialize, list tools, call tools
  const init = await call("POST", "/mcp", { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } }, auth);
  assert.equal(init.json.result.protocolVersion, "2025-06-18");
  assert.ok(init.json.result.instructions.includes("jobs_create"));
  const notif = await call("POST", "/mcp", { jsonrpc: "2.0", method: "notifications/initialized" }, auth);
  assert.equal(notif.status, 202);
  const tools = await call("POST", "/mcp", { jsonrpc: "2.0", id: 2, method: "tools/list" }, auth);
  const names = tools.json.result.tools.map((t: any) => t.name);
  for (const n of ["workspace_overview", "contacts_create", "invoices_send", "jobs_create", "content_search_examples", "knowledge_search"]) assert.ok(names.includes(n), n);
  assert.ok(!names.includes("questions_answer"));
  const created = await call("POST", "/mcp", { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "contacts_create", arguments: { name: "From MCP", email: "mcp@example.com" } } }, auth);
  assert.equal(created.json.result.isError, undefined);
  assert.equal(created.json.result.structuredContent.name, "From MCP");
  const bad = await call("POST", "/mcp", { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "contacts_create", arguments: {} } }, auth);
  assert.equal(bad.json.result.isError, true);
  const roTools = await call("POST", "/mcp", { jsonrpc: "2.0", id: 5, method: "tools/list" }, { authorization: `Bearer ${readKey}` });
  assert.ok(!roTools.json.result.tools.some((t: any) => t.name === "contacts_create"));
  const noAuth = await call("POST", "/mcp", { jsonrpc: "2.0", id: 6, method: "tools/list" }, {});
  assert.equal(noAuth.status, 401);
});

test("content library is searchable and playbooks readable", async () => {
  const s = await call("GET", "/api/v1/content/library/search?query=pricing&limit=5");
  assert.equal(s.status, 200);
  assert.ok(s.json.examples.length > 0);
  assert.ok(s.json.examples[0].source_url);
  const books = await call("GET", "/api/v1/content/library/playbooks");
  assert.equal(books.json.stats.total, 22);
  assert.equal(books.json.stats.by_library.length, 11);
  for (const { library, n } of books.json.stats.by_library) {
    assert.equal(n, 2);
    const guide = await call("GET", "/api/v1/content/library/playbooks/read?name=patterns/" + library);
    assert.equal(guide.status, 200, library);
    assert.match(guide.json.text, /## Worked examples/);
    const samples = await call("GET", "/api/v1/content/library/search?library=" + library);
    assert.equal(samples.json.examples.length, n);
    for (const row of samples.json.examples) assert.ok(guide.json.text.includes(row.text));
  }
  const missing = await call("GET", "/api/v1/content/library/search?query=zzznomatchingtopic");
  assert.deepEqual(missing.json.examples, []);
  const hooks = await call("GET", "/api/v1/content/library/playbooks/read?name=core/hooks");
  assert.ok(hooks.json.text.length > 500);
  const escape = await call("GET", "/api/v1/content/library/playbooks/read?name=../../SKILL");
  assert.notEqual(escape.status, 200);
});

test("the AI team: CEO delegates, manager runs workers, reviews, asks the owner, reports back", async () => {
  // A scripted model that behaves like each role would.
  setMockProvider(async (req) => {
    const sys = req.system;
    const last = req.messages[req.messages.length - 1];
    const toolResults = last.content.filter((b: any) => b.type === "tool_result");
    const usage = { input: 1000, output: 200, cacheRead: 0 };
    const call = (name: string, input: any) => ({ content: [{ type: "tool_use", id: `tu_${Math.random().toString(36).slice(2)}`, name, input }], stopReason: "tool_use" as const, usage, model: "mock-1" });
    const say = (text: string) => ({ content: [{ type: "text", text }], stopReason: "end_turn" as const, usage, model: "mock-1" });
    if (sys.includes("## Your role: CEO")) {
      if (!toolResults.length) {
        const team = req.tools.find((t) => t.name === "assign_to_manager");
        assert.ok(team);
        const managerId = sys.match(/\(Money, id (agt_[a-z0-9]+)\)/)?.[1];
        assert.ok(managerId, "CEO sees the Money manager in the team list");
        return call("assign_to_manager", { manager_id: managerId, title: "Chase deposits", brief: "Find unpaid deposits and remind clients." });
      }
      return say(`Done. ${JSON.parse(toolResults[0].content)[0].result}`);
    }
    if (sys.includes("## Your role: Head of Finance") || sys.includes("Mission: Get paid on time")) {
      const n = req.messages.filter((m) => m.role === "user").length;
      if (n === 1) return call("start_workers", { jobs: [{ title: "List unpaid deposits", brief: "List them" }, { title: "Draft reminders", brief: "Draft them", skill: "chase-deposits" }] });
      if (n === 2) {
        const kids = JSON.parse(toolResults[0].content);
        assert.equal(kids.length, 2);
        return call("send_back", { job_id: kids[1].job_id, notes: "Make it warmer." });
      }
      if (n === 3) return call("ask_owner", { question: "Pause work for overdue clients?", options: ["Yes", "No"] });
      if (n === 4) {
        assert.match(toolResults[0].content, /owner answered: No/);
        return call("metrics_record", { key: "deposits_chased", label: "Deposits chased", value: 2 });
      }
      return say("Chased 2 deposits; owner chose not to pause anyone.");
    }
    // worker
    if (sys.includes("## Your role: worker")) {
      if (!toolResults.length && !last.content.some((b: any) => b.type === "text" && b.text.includes("sent it back"))) return call("invoices_list", { unpaid_deposit: true });
      if (last.content.some((b: any) => b.type === "text" && b.text.includes("sent it back"))) return say("Revised: warmer reminders drafted.");
      return say("Found the unpaid deposits.");
    }
    return say("ok");
  });

  const chat = await call("POST", "/api/app/chat", { text: "Chase any unpaid deposits" });
  assert.equal(chat.status, 200, JSON.stringify(chat.json));
  await drain();
  // the manager is now waiting for the owner's decision
  const qs = await call("GET", "/api/v1/questions?status=open");
  const q = qs.json.find((x: any) => x.kind === "choice");
  assert.ok(q, "a question card was created");
  const ans = await call("POST", `/api/v1/questions/${q.id}/answer`, { option: q.options[1].id });
  assert.equal(ans.status, 200, JSON.stringify(ans.json));
  await drain();

  const ceoJob = one<any>("SELECT * FROM jobs WHERE id = ?", chat.json.jobId);
  assert.equal(ceoJob.status, "done", ceoJob.error ?? "");
  assert.match(ceoJob.result, /Chased 2 deposits/);
  const workers = all<any>("SELECT * FROM jobs WHERE parent_job_id IN (SELECT id FROM jobs WHERE parent_job_id = ?)", chat.json.jobId);
  assert.equal(workers.length, 2);
  assert.ok(workers.some((w) => w.revisions === 1 && /warmer/.test(w.result)));
  const msgs = await call("GET", `/api/app/conversations/${chat.json.conversationId}/messages`);
  const roles = msgs.json.messages.map((m: any) => m.role);
  assert.deepEqual([roles[0], roles[roles.length - 1]], ["user", "assistant"]);
  assert.ok(msgs.json.messages.some((m: any) => m.role === "event" && /Asked .* to: Chase deposits/.test(m.content)));
  const usage = await call("GET", "/api/app/usage?days=7");
  assert.ok(usage.json.by_agent.length >= 3);
  const cards = await call("GET", "/api/app/scorecards");
  const money = cards.json.find((c: any) => c.agent.area === "money");
  assert.equal(money.metrics[0].key, "deposits_chased");
});

test("agents' risky actions wait for approval; budget cap pauses work", async () => {
  setMockProvider(async (req) => {
    const last = req.messages[req.messages.length - 1];
    if (!last.content.some((b: any) => b.type === "tool_result"))
      return { content: [{ type: "tool_use", id: "tu_1", name: "email_send", input: { to: "x@example.com", subject: "Hi", body: "Hello" } }], stopReason: "tool_use", usage: { input: 10, output: 5, cacheRead: 0 }, model: "mock-1" };
    assert.match(last.content[0].content, /awaiting_approval/);
    return { content: [{ type: "text", text: "Queued for your approval." }], stopReason: "end_turn", usage: { input: 10, output: 5, cacheRead: 0 }, model: "mock-1" };
  });
  const j = await call("POST", "/api/v1/jobs", { title: "Email X", brief: "Send it" });
  await drain();
  assert.equal(one<any>("SELECT status FROM jobs WHERE id = ?", j.json.id).status, "done");
  assert.ok(one("SELECT 1 FROM questions WHERE job_id = ? AND kind = 'approval' AND status = 'open'", j.json.id));

  // budget: set to a tiny amount with real-model pricing so cost accrues
  await call("PATCH", "/api/app/workspace", { settings: { monthly_budget_usd: 0.000001 } });
  db().prepare("INSERT INTO usage (id, workspace_id, provider, model, cost_usd, created_at) VALUES ('u_x', (SELECT id FROM workspaces LIMIT 1), 'anthropic', 'claude-opus-5-6', 1, ?)").run(new Date().toISOString());
  const j2 = await call("POST", "/api/v1/jobs", { title: "Another", brief: "Anything" });
  await drain();
  const blocked = one<any>("SELECT status, error FROM jobs WHERE id = ?", j2.json.id);
  assert.equal(blocked.status, "blocked");
  assert.match(blocked.error, /budget/);
  await call("PATCH", "/api/app/workspace", { settings: { monthly_budget_usd: null } });
});

test("Sign in with Claude (OpenID Connect with PKCE) creates and signs in a user", async () => {
  const start = await app.inject({ method: "GET", url: "/auth/oidc/claude/start?return=/app" });
  assert.equal(start.statusCode, 302);
  const loc = new URL(start.headers.location as string);
  assert.equal(loc.searchParams.get("code_challenge_method"), "S256");
  assert.equal(loc.searchParams.get("client_id"), "claude-test-client");
  assert.equal(loc.searchParams.get("redirect_uri"), "http://localhost:3999/auth/oidc/claude/callback");
  const state = loc.searchParams.get("state")!;
  nextClaims = { sub: "claude-user-123", email: "newbie@example.com", email_verified: true, name: "New Bie", nonce: loc.searchParams.get("nonce") };
  const cb = await app.inject({ method: "GET", url: `/auth/oidc/claude/callback?code=abc&state=${state}&iss=${encodeURIComponent("https://identity.anthropic.com/users")}` });
  assert.equal(cb.statusCode, 302, String(cb.body));
  assert.equal(cb.headers.location, "/app");
  assert.ok(String(cb.headers["set-cookie"]).includes("bsid="));
  assert.match(lastTokenRequest!.body, /code_verifier=/);
  assert.match(lastTokenRequest!.body, /client_secret=claude-test-secret/);
  const user = one<any>("SELECT * FROM users WHERE email = 'newbie@example.com'");
  assert.ok(user);
  assert.ok(one("SELECT 1 FROM identities WHERE provider = 'claude' AND subject = 'claude-user-123'"));
  // replaying the same state fails (single use)
  const replay = await app.inject({ method: "GET", url: `/auth/oidc/claude/callback?code=abc&state=${state}` });
  assert.match(String(replay.headers.location), /error=/);
  // wrong nonce is rejected
  const s2 = new URL((await app.inject({ method: "GET", url: "/auth/oidc/claude/start" })).headers.location as string);
  nextClaims = { sub: "claude-user-999", nonce: "wrong" };
  const bad = await app.inject({ method: "GET", url: `/auth/oidc/claude/callback?code=abc&state=${s2.searchParams.get("state")}` });
  assert.match(String(bad.headers.location), /error=/);
  // ChatGPT isn't configured in this test, so it refuses to start
  const gpt = await app.inject({ method: "GET", url: "/auth/oidc/chatgpt/start" });
  assert.equal(gpt.statusCode, 400);
});

test("billing webhook events update the subscription", async () => {
  const ws = one<any>("SELECT id FROM workspaces LIMIT 1");
  handleStripeEvent({ type: "checkout.session.completed", data: { object: { mode: "subscription", client_reference_id: ws.id, customer: "cus_1", subscription: "sub_1" } } } as any);
  assert.equal(one<any>("SELECT subscription_status FROM workspaces WHERE id = ?", ws.id).subscription_status, "active");
  handleStripeEvent({ type: "customer.subscription.deleted", data: { object: { id: "sub_1", customer: "cus_1", status: "canceled", metadata: { workspace_id: ws.id } } } } as any);
  assert.equal(one<any>("SELECT subscription_status FROM workspaces WHERE id = ?", ws.id).subscription_status, "canceled");
});

test("docs for agents: OpenAPI, llms.txt and team invites", async () => {
  const spec = await call("GET", "/openapi.json", undefined, {});
  const ops = Object.values(spec.json.paths).reduce((n: number, p: any) => n + Object.keys(p).length, 0);
  assert.ok(ops > 60, `${ops} operations`);
  const llms = await app.inject({ method: "GET", url: "/llms.txt" });
  assert.match(llms.body, /jobs_create/);
  const inv = await call("POST", "/api/app/invites", { email: "staff@example.com", role: "member" });
  assert.equal(inv.status, 200);
  const token = inv.json.link.split("/invite/")[1];
  const info = await call("GET", `/auth/invite/${token}`, undefined, {});
  assert.equal(info.json.role, "member");
  // the invited person signs up and joins the workspace instead of getting a new one
  const saved = cookie;
  cookie = "";
  const su = await call("POST", "/auth/signup", { name: "Staff", email: "staff@example.com", password: "password123" });
  assert.equal(su.status, 200);
  const me = await call("GET", "/auth/me");
  assert.equal(me.json.role, "member");
  // members can't change settings
  const patch = await call("PATCH", "/api/app/workspace", { name: "Hacked" });
  assert.equal(patch.status, 403);
  cookie = saved;
});

test("every agent carries the creator's lineage and rules", async () => {
  const { systemPrompt } = await import("../server/agents/runtime.js");
  const { LINEAGE } = await import("../server/agents/kernel/lineage.js");
  const agent = one<any>("SELECT * FROM agents WHERE kind = 'ceo' LIMIT 1");
  const job = one<any>("SELECT * FROM jobs LIMIT 1");
  const text = systemPrompt(agent, job);
  assert.equal(LINEAGE.creator, "Ayush Satti");
  assert.match(text, /Bureau was created by Ayush Satti/);
  assert.match(text, /The owner decides/);
});
