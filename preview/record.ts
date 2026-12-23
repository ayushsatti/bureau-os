/**
 * Builds the demo data for the static design preview.
 * Runs the real server in-process with a scripted stand-in model, then records the JSON the screens ask for.
 * Output: preview/fixtures.json (no keys, no real people, no content-library text).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bureau-preview-"));
process.env.NODE_ENV = "test";
process.env.DATA_DIR = dir;
process.env.BASE_URL = "https://preview.bureau.local";
process.env.AI_FORCE_PROVIDER = "mock";
process.env.CONTENT_LIBRARY_DIR = path.resolve("preview/lib");
process.env.SUPERADMIN_EMAILS = "maya@example.com";
// The desktop app's local mode: no accounts, a per-launch token instead of sign-in.
process.env.BUREAU_LOCAL = "1";
process.env.LOCAL_TOKEN = "preview-local-token";
process.env.BUREAU_WORKDIR = dir;
process.env.USERNAME = "Maya";
process.env.USER = "Maya";
// Never look at this machine's own Claude Code or Codex: the engine status shown in the preview is made up below.
process.env.PATH = "/usr/bin:/bin";
for (const p of ["CLAUDE", "CHATGPT", "GOOGLE"]) {
  process.env[`${p}_CLIENT_ID`] = "preview";
  process.env[`${p}_CLIENT_SECRET`] = "preview";
}

const { buildApp } = await import("../server/app.js");
const { ensureLocalOwner } = await import("../server/auth/session.js");
const { db, all, run } = await import("../server/db.js");
const { seedBuiltinSkills } = await import("../server/agents/builder.js");
const { importLibrary } = await import("../server/content/library.js");
const { setMockProvider } = await import("../server/agents/providers.js");
const { drain } = await import("../server/agents/runtime.js");

db();
seedBuiltinSkills();
importLibrary(true);
const app = await buildApp();
ensureLocalOwner();
let cookie = "blocal=preview-local-token";
async function call(method: string, url: string, payload?: unknown) {
  const res = await app.inject({ method: method as any, url, payload: payload as any, headers: { cookie, "x-bureau-csrf": "1" } });
  const sc = res.headers["set-cookie"];
  if (sc) {
    const map = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c]));
    for (const c of Array.isArray(sc) ? sc : [sc]) map.set(c.split("=")[0], c.split(";")[0]);
    cookie = [...map.values()].join("; ");
  }
  let json: any = null;
  try {
    json = res.json();
  } catch {}
  if (res.statusCode >= 400) console.warn(method, url, res.statusCode, JSON.stringify(json).slice(0, 200));
  return json;
}

const profile = { business_name: "Northlight Studio", what_you_sell: "Brand, web and social content for local businesses", customers: "Clinics, shops and studios", week_eaters: "Chasing invoices, answering enquiries, planning posts" };
const plan = await call("POST", "/api/app/onboarding/design", { profile });
await call("POST", "/api/app/onboarding/apply", { profile, plan, routines: ["weekly-plan", "chase-deposits"], timezone: "Asia/Kolkata" });
await call("POST", "/api/app/sample-data", {});
const form = { business_name: "Northlight Studio", website: "https://northlight.example", what_you_sell: "Brand, web and social content for local businesses. Starter pack $1,200, monthly content $900/mo.", customers: "Clinics, shops and studios in Pune", offers_and_prices: "Starter video pack $1,200; monthly content $900/mo; website refresh from $2,400", location: "Pune, India", tone: "Warm, calm, no hype", goals: "10 new clinic clients; stop chasing invoices", competitors: "", never_do: "Share client details; discount without asking" };

// A scripted stand-in model so the AI team leaves a realistic trail of work.
const fx0: Record<string, any> = {};
const usage = { input: 2400, output: 520, cacheRead: 1800 };
const BRIEF = {
  summary: "Northlight Studio makes brand, web and social content for local clinics, shops and studios in Pune. Owners hire them to look as good online as they are in person.",
  positioning: "A small senior team that ships a month of content in a week, without agency overhead.",
  voice: { tone: "Warm, calm and specific. No hype.", do: ["Lead with the client's result", "Use plain words and short sentences", "Name real numbers when we have them", "End with one clear next step"], dont: ["Buzzwords like synergy or game-changer", "Promises we can't measure", "More than one exclamation mark", "Discounting in the first message"], sample_line: "Your clinic already has the patients' trust. Let's make your page show it." },
  icps: [
    { name: "Clinic owners", who: "Owners of dental and physio clinics with 1 to 3 locations who want more local patients.", pains: ["Empty weekday slots", "Outdated website", "No time to post"], triggers: ["Opening a new location", "A competitor's new ads"], where_to_find: ["Google Maps listings", "Local healthcare groups", "LinkedIn"], message: "Fill your weekday slots with patients who already live nearby." },
    { name: "Boutique shop owners", who: "Independent fashion and home stores with a loyal walk-in crowd but weak online sales.", pains: ["Instagram that doesn't sell", "Seasonal slumps", "Product photos look cheap"], triggers: ["Festive season planning", "Launching a new collection"], where_to_find: ["Instagram", "Local markets and pop-ups"], message: "Make your Instagram sell what your shop floor already does." },
    { name: "Studio founders", who: "Yoga, dance and fitness studios that run on memberships.", pains: ["Churn after 3 months", "Class schedule confusion"], triggers: ["New term or batch", "Rent going up"], where_to_find: ["Instagram", "WhatsApp community groups"], message: "Keep members past month three with content they actually open." },
  ],
  offers: ["Starter video pack, $1,200", "Monthly content, $900 a month", "Website refresh, from $2,400"],
  rules: ["Reply to new enquiries within the same business day", "Always quote prices from the offers list; never invent a discount", "Ask for a 50% deposit before booking a shoot", "Never share one client's details with another", "Send every draft to the owner before it goes to a client", "Write in the brand voice: warm, calm, specific", "Chase unpaid invoices politely after 3 days, then weekly", "Keep a note of every client decision in Knowledge"],
  first_tasks: ["Reply to the three open enquiries", "Draft next week's posts", "Chase the overdue invoice", "Find 10 clinics nearby with weak websites", "Write a one-page offer sheet"],
};
const tool = (name: string, input: any) => ({ content: [{ type: "tool_use", id: `tu_${Math.random().toString(36).slice(2)}`, name, input }], stopReason: "tool_use" as const, usage, model: "claude-opus-5-6" });
const say = (text: string) => ({ content: [{ type: "text", text }], stopReason: "end_turn" as const, usage, model: "claude-opus-5-6" });
setMockProvider(async (req) => {
  const sys = req.system;
  const last = req.messages[req.messages.length - 1];
  const results = last.content.filter((b: any) => b.type === "tool_result");
  const firstUser = req.messages[0]?.content?.find?.((b: any) => b.type === "text")?.text ?? "";
  const n = req.messages.filter((m) => m.role === "user").length;
  if (sys.includes("write their company brief")) return say(JSON.stringify(BRIEF));
  if (sys.includes("## Your role: CEO")) {
    const managers = [...sys.matchAll(/\(([A-Za-z &]+), id (agt_[a-z0-9]+)\)/g)];
    const pick = (area: string) => managers.find((m) => m[1].toLowerCase().includes(area))?.[2] ?? managers[0]?.[2];
    if (!results.length) {
      if (/deposit|invoice|paid/i.test(firstUser)) return tool("assign_to_manager", { manager_id: pick("money"), title: "Chase unpaid deposits", brief: "Find invoices with unpaid deposits or past due dates and draft friendly reminders." });
      if (/instagram|post|content/i.test(firstUser)) return tool("assign_to_manager", { manager_id: pick("marketing"), title: "Plan next week's posts", brief: "Plan five Instagram and LinkedIn posts for next week around the spring campaign." });
      return say("I looked at the week. Nothing urgent needs the team right now.");
    }
    return say(/deposit|invoice/i.test(firstUser) ? "Done. Otto chased the one overdue invoice and the open deposit, and drafted two warm reminders for you to send. You chose not to pause work for anyone. The summary is in Reports." : "Iris has a plan ready and one question for you.");
  }
  if (sys.includes("## Your role: worker")) {
    const revised = last.content.some((b: any) => b.type === "text" && b.text.includes("sent it back"));
    if (revised) return say("Revised: both reminders now open with thanks for the project and offer bank transfer.");
    if (/deposit|reminder|invoice/i.test(firstUser)) {
      if (!results.length) return tool("invoices_list", { status: "overdue" });
      return say("Found INV-S002 (Okafor & Sons, $850, 9 days late) and the open $1,260 deposit on INV-S003 (Raman Interiors).");
    }
    if (!results.length) return tool("content_create", { platform: "instagram", format: "carousel", title: "3 questions to ask before a rebrand", body: "Slide 1: Thinking about a rebrand?\nSlide 2: What do customers already remember about you?\nSlide 3: What must stay?\nSlide 4: What does success look like in 90 days?", status: "draft" });
    return say("Drafted the carousel and two LinkedIn posts in the content calendar.");
  }
  // managers
  if (/Money|Finance|paid/i.test(sys) && /deposit/i.test(firstUser)) {
    if (n === 1) return tool("start_workers", { jobs: [{ title: "Find unpaid deposits", brief: "List overdue invoices and open deposits." }, { title: "Draft reminders", brief: "Draft one friendly reminder per client.", skill: "chase-deposits" }] });
    if (n === 2) return tool("send_back", { job_id: JSON.parse(results[0].content)[1].job_id, notes: "Make them warmer and mention bank transfer." });
    if (n === 3) return tool("ask_owner", { question: "Pause new work for clients with overdue invoices?", options: ["Yes, pause", "No, keep going"] });
    if (n === 4) return tool("documents_create", { kind: "report", title: "Deposits and overdue invoices", summary: "$2,110 is waiting on two clients. Two reminders are drafted and ready for you to send.", body: "## What we found\n\nOne invoice is past due and one deposit is still open.\n\n## Next\n\nSend the two drafted reminders. We'll check again on Friday.", data: { stats: [{ label: "Waiting", value: "$2,110", tone: "bad" }, { label: "Paid this month", value: "$4,700", delta: "+18%", tone: "good" }, { label: "Days to get paid", value: "11", delta: "-3", tone: "good" }], charts: [{ type: "bar", title: "Cash in by week", labels: ["W1", "W2", "W3", "W4"], series: [{ name: "Paid", values: [1500, 0, 3200, 1500] }], unit: "$" }], checklist: [{ text: "Find overdue invoices", done: true }, { text: "Draft reminders", done: true }, { text: "Owner sends reminders", done: false }] } });
    if (n === 5) return tool("metrics_record", { key: "deposits_chased", label: "Deposits chased", value: 2 });
    return say("Chased 2 payments worth $2,110. Reminders drafted; owner chose not to pause anyone.");
  }
  if (n === 1) return tool("start_workers", { jobs: [{ title: "Draft spring carousel", brief: "One carousel on rebrand questions.", skill: "content-creation" }] });
  if (n === 2) return tool("ask_owner", { question: "Should next week's posts lead with the spring campaign offer or the client story from Weiss Dental?", options: ["Spring offer", "Client story"] });
  return say("Plan ready.");
});

const chat1 = await call("POST", "/api/app/chat", { text: "Chase any unpaid deposits and tell me what's waiting" });
fx0.brief = await call("POST", "/api/app/company/brief", { form });
await drain();
let qs = await call("GET", "/api/v1/questions?status=open");
const q1 = qs.find((x: any) => /Pause new work/.test(x.question ?? x.title ?? ""));
if (q1) await call("POST", `/api/v1/questions/${q1.id}/answer`, { option: q1.options[1].id });
await drain();
await call("POST", "/api/app/chat", { text: "Plan next week's Instagram posts" });
await drain();
// A chat driven by slash commands: a rule, a command on this computer, and several queued tasks.
const cmd = await call("POST", "/api/app/chat", { text: "/rule Always reply to clinic enquiries before 6pm" });
await call("POST", "/api/app/chat", { text: "/run echo Backups checked && date +%A", conversation_id: cmd.conversationId });
await call("POST", "/api/app/chat", { text: "/tasks\nDraft a follow-up for the Weiss Dental quote\nFind 10 clinics near Baner with weak websites", conversation_id: cmd.conversationId });
await drain();
await call("POST", "/api/app/chat", { text: "/skills", conversation_id: cmd.conversationId });
// one more record of work still in flight, for the live view
run("UPDATE jobs SET created_at = datetime(created_at, '-3 hours') WHERE conversation_id = ?", chat1?.conversationId ?? "");

// Record what the screens ask for.
const fx: Record<string, any> = {};
const get = async (u: string) => (fx[u] = await call("GET", u));
const urls = [
  "/auth/me", "/auth/providers", "/api/app/bootstrap", "/api/billing/plans", "/api/app/members", "/api/app/usage?days=7", "/api/app/usage?days=30", "/api/app/usage?days=90",
  "/api/app/api-keys", "/api/app/scorecards", "/api/app/webhooks", "/api/v1/contacts?limit=200", "/api/v1/content?limit=200", "/api/v1/deals?limit=200",
  "/api/v1/documents?limit=100", "/api/v1/jobs?status=queued,running,waiting&limit=100", "/api/v1/jobs?status=queued,running,waiting,blocked&top_level=true&limit=8",
  "/api/v1/knowledge?limit=200", "/api/v1/schedules", "/api/v1/skills", "/api/v1/tasks?limit=200", "/api/v1/team", "/api/v1/team?include_workers=true",
  "/api/v1/questions?status=open", "/api/v1/questions?status=answered", "/api/v1/jobs?top_level=true&limit=100", "/api/v1/inbox?limit=100",
  "/api/v1/invoices?kind=invoice&limit=200", "/api/v1/invoices?kind=quote&limit=200", "/api/admin/overview",
  "/api/v1/content/library/search?limit=24&annotated_only=true", "/api/v1/content/library/playbooks",
  "/api/app/company", "/api/app/conversations", "/api/v1/rules", "/api/v1/jobs?status=queued,running,waiting,blocked&top_level=true&limit=12",
];
for (const u of urls) await get(u);
for (const j of all<any>("SELECT id FROM jobs")) await get(`/api/v1/jobs/${j.id}`);
for (const d of fx["/api/v1/documents?limit=100"] ?? []) await get(`/api/v1/documents/${d.id}`);
for (const i of [...(fx["/api/v1/invoices?kind=invoice&limit=200"] ?? []), ...(fx["/api/v1/invoices?kind=quote&limit=200"] ?? [])]) await get(`/api/v1/invoices/${i.id}`);
for (const m of fx["/api/v1/inbox?limit=100"] ?? []) await get(`/api/v1/inbox/${m.id}`);
for (const c of all<any>("SELECT id FROM conversations")) await get(`/api/app/conversations/${c.id}/messages`);
fx["POST /api/app/onboarding/design"] = plan;
fx["POST /api/app/company/brief"] = fx0.brief;
// Made-up engine status for the preview: Claude Code connected, Codex installed but not signed in.
const engine = (id: string, label: string, vendor: string, signedIn: boolean) => ({ id, label, vendor, installed: true, version: id === "codex" ? "codex-cli 0.80.0" : "2.3.0 (Claude Code)", signedIn, account: signedIn ? "maya@example.com" : null, path: null, message: signedIn ? "Signed in" : "Installed, not signed in", models: [], npmAvailable: true, signInHelp: `Press Sign in. A window opens where you sign in to ${label} with your own ${vendor} account.` });
fx["/api/app/engines"] = { local: true, preferred: "auto", engines: [engine("claude-code", "Claude Code", "Anthropic", true), engine("codex", "Codex", "OpenAI", false)], api_keys: [], connected: true };
fx["/api/app/bootstrap"].app.engines_ready = { "claude-code": true, codex: false };
fx["/api/app/bootstrap"].app.work_dir = "C:\\Users\\Maya\\Bureau";

let text = JSON.stringify(fx);
// keep the preview free of anything secret-looking
text = text.replace(/\/tmp\/bureau-preview-[A-Za-z0-9]+/g, "C:\\\\Users\\\\Maya\\\\Bureau").replace(/"inbound_token":"[^"]*"/g, '"inbound_token":"preview"').replace(/bk_[A-Za-z0-9_-]{8,}/g, "bk_preview");
fs.writeFileSync("preview/fixtures.json", text);
console.log("recorded", Object.keys(fx).length, "responses,", Math.round(text.length / 1024), "KB");
process.exit(0);
