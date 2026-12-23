// Renders every screen of the built web app in jsdom against a running server and reports errors.
// Usage: node tests/render/check.mjs http://localhost:PORT
import { JSDOM, VirtualConsole } from "jsdom";
import { build } from "esbuild";
import fs from "node:fs";

const base = process.argv[2];

const result = await build({ write: false, entryPoints: ["web/src/main.tsx"], bundle: true, format: "iife",  loader: { ".css": "empty", ".woff2": "empty", ".woff": "empty" }, jsx: "automatic", define: { "process.env.NODE_ENV": '"development"' }, logLevel: "error" });
const code = result.outputFiles[0].text;

// Local (desktop) mode: no accounts; the per-launch token cookie stands in for sign-in.
const LOCAL = process.env.LOCAL_TOKEN || "";
let cookie = LOCAL ? `blocal=${LOCAL}` : "";
async function req(method, path, body) {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-bureau-csrf": "1", cookie }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}), redirect: "manual" });
  const sc = r.headers.getSetCookie?.() ?? [];
  if (sc.length) {
    const map = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c]));
    for (const c of sc) map.set(c.split("=")[0], c.split(";")[0]);
    cookie = [...map.values()].join("; ");
  }
  const t = await r.text();
  try { return JSON.parse(t); } catch { return t; }
}

const results = [];
// seed: owner, team, sample data, a report and an approval card
if (LOCAL) results.push(await renderRoute("/app/onboarding", "Connect your AI"));
if (!LOCAL) await req("POST", "/auth/signup", { name: "Maya Chen", email: "maya@example.com", password: "password123", business: "Bloom Studio" });
const profile = { business_name: "Bloom Studio", what_you_sell: "Wedding and event florals in Austin. Packages from $1,800.", customers: "Couples and planners", week_eaters: "Enquiries, deposits, Instagram" };
const plan = await req("POST", "/api/app/onboarding/design", { profile });
await req("POST", "/api/app/onboarding/apply", { profile, plan, routines: ["weekly-plan", "chase-deposits", "client-replies"], timezone: "America/Chicago" });
await req("POST", "/api/app/sample-data");
const doc = await req("POST", "/api/v1/documents", { title: "Money this week", summary: "You were paid $4,700 this week, $850 is overdue.", body: "## What to do\n- Chase Daniel's invoice\n- Confirm Priya's deposit", data: { stats: [{ label: "Paid this month", value: "$4,700", delta: "+18%", tone: "good" }, { label: "Overdue", value: "$850", tone: "bad" }], charts: [{ type: "bar", title: "Paid per week", labels: ["W1", "W2", "W3", "W4"], series: [{ name: "Paid", values: [1800, 2600, 1500, 4700] }] }], checklist: [{ text: "Send reminder to Daniel", done: false }, { text: "Record Priya's deposit", done: true }] } });
const key = await req("POST", "/api/app/api-keys", { name: "render" });
await fetch(base + "/api/v1/email", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key.key}` }, body: JSON.stringify({ to: "priya@example.com", subject: "Your deposit", body: "Hi Priya, a friendly reminder about the deposit for your date." }) });
const invoices = await req("GET", "/api/v1/invoices?kind=invoice");
const sent = invoices.find((i) => i.status !== "draft");

const chat = await req("POST", "/api/app/chat", { text: "/rule Always reply to enquiries within one working day" });
await req("POST", "/api/app/chat", { text: "/help", conversation_id: chat.conversationId });
let routes = ["/", "/login", "/signup", "/app", `/app?c=${chat.conversationId}`, "/app/company", "/app/team", "/app/questions", "/app/work", "/app/reports", `/app/reports/${doc.id}`, "/app/clients", "/app/money", "/app/inbox", "/app/content", "/app/knowledge", "/app/tasks", "/app/skills", "/app/usage", "/app/settings/business", "/app/settings/ai", "/app/settings/approvals", "/app/settings/email", "/app/settings/people", "/app/settings/developers", "/app/settings/billing", "/app/settings/account", "/app/admin", `/p/invoice/${sent.public_token}`];
if (LOCAL) routes = routes.filter((r) => !["/", "/login", "/signup", "/app/admin", "/app/settings/billing", "/app/settings/people"].includes(r));
const expect = { "/": "runs itself", "/login": "Welcome back", "/app": "get done", [`/app?c=${chat.conversationId}`]: "within one working day", "/app/company": "House rules", "/app/settings/ai": LOCAL ? "Claude Code" : "API key", "/app/team": "Your", "/app/questions": "Send email to priya@example.com", "/app/money": "INV-S00", "/app/clients": "Showroom refresh", "/app/inbox": "Mei Tanaka", "/app/content": "Content", "/app/skills": "Chase deposits", "/app/settings/developers": "/mcp", "/app/admin": "Bloom Studio" };

async function renderRoute(route, want) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => errors.push(String(e?.message ?? e)));
  vc.on("error", (...a) => { const s = a.map(String).join(" "); if (!/Warning:|act\(|not wrapped|Download the React DevTools/.test(s)) errors.push(s); });
  const dom = new JSDOM(`<!doctype html><html><body><div id="root"></div></body></html>`, { url: base + route, runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  w.fetch = (u, o = {}) => fetch(new URL(String(u), base), { ...o, headers: { ...(o.headers || {}), cookie } });
  w.EventSource = class { constructor() {} addEventListener() {} close() {} };
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.scrollTo = () => {};
  w.ResizeObserver = class { observe() {} disconnect() {} };
  Object.defineProperty(w, "localStorage", { value: { getItem: () => null, setItem() {}, removeItem() {} } });
  try { w.eval(code); } catch (e) { errors.push("eval: " + e.message); }
  await new Promise((r) => setTimeout(r, 1800));
  const text = w.document.body.textContent || "";
  const ok = errors.length === 0 && text.trim().length > 40 && (!want || text.includes(want));
  console.log(`${ok ? "OK  " : "FAIL"} ${route.padEnd(36)} ${text.trim().length} chars${want && !text.includes(want) ? ` (missing "${want}")` : ""}${errors.length ? "\n     " + errors.slice(0, 3).join("\n     ") : ""}`);
  w.close();
  return ok;
}
for (const route of routes) results.push(await renderRoute(route, expect[route]));
const failures = results.filter((r) => !r).length;
console.log(failures ? `${failures} screen(s) failed` : `All ${results.length} screens rendered without errors.`);
process.exit(failures ? 1 : 0);
