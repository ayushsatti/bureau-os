// The desktop (local mode) build: no sign-in screen, chat commands, house rules, company setup,
// bundled open-source skills, and the Claude Code / Codex engines driven through their CLIs.
// Fake "claude" and "codex" programs stand in for the real CLIs so nothing is sent anywhere.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bureau-local-"));
const bin = fs.mkdtempSync(path.join(os.tmpdir(), "bureau-fakebin-"));
const fakeClaude = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("9.9.9 (Claude Code, fake)"); process.exit(0); }
if (args[0] === "auth" && args[1] === "status") { console.log(JSON.stringify({ loggedIn: true, email: "owner@example.com" })); process.exit(0); }
let input = ""; process.stdin.on("data", (d) => (input += d)); process.stdin.on("end", () => {
  const fs = require("fs");
  const sys = fs.readFileSync(args[args.indexOf("--system-prompt-file") + 1], "utf8");
  if (!args.includes("--json-schema") || !args.includes("--tools")) { console.log(JSON.stringify({ is_error: true, result: "bad flags" })); return; }
  let out;
  if (sys.includes("write their company brief")) out = { action: "reply", reply: JSON.stringify({ summary: "Northlight makes brand videos for clinics.", positioning: "Fast, calm, clinic-savvy.", voice: { tone: "warm and plain", do: ["short sentences"], dont: ["hype"], sample_line: "We'll have it ready Friday." }, icps: [{ name: "Busy dental clinics", who: "Owners of 1-3 chair practices", pains: ["no time"], triggers: ["new opening"], where_to_find: ["LinkedIn"], message: "Videos without the hassle." }], offers: ["Clinic video pack, $1,200"], rules: ["Reply to enquiries the same day", "Never promise medical outcomes"], first_tasks: ["Draft a welcome email"] }), tool_name: "", tool_input_json: "{}" };
  else if (sys.includes("## Your role: CEO") && !input.includes("TOOL RESULT")) out = { action: "tool", reply: "", tool_name: "rules_list", tool_input_json: "{}" };
  else out = { action: "reply", reply: "Ready. I read the rules: " + (input.includes("same day") ? "same-day replies." : "none yet."), tool_name: "", tool_input_json: "{}" };
  console.log(JSON.stringify({ type: "result", is_error: false, result: "", structured_output: out, usage: { input_tokens: 1200, output_tokens: 80, cache_read_input_tokens: 0 } }));
});
`;
fs.writeFileSync(path.join(bin, "claude"), fakeClaude, { mode: 0o755 });
const fakeCodex = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("codex 0.0.0-fake"); process.exit(0); }
if (args[0] !== "exec" || args[args.indexOf("--sandbox") + 1] !== "read-only") process.exit(1);
const schema = JSON.parse(fs.readFileSync(args[args.indexOf("--output-schema") + 1], "utf8"));
const prompt = fs.readFileSync(0, "utf8");
if (!schema.properties.action || !prompt.includes("Check the schedule")) process.exit(1);
fs.writeFileSync(args[args.indexOf("--output-last-message") + 1], JSON.stringify({
  action: "reply", reply: "Schedule checked.", tool_name: "", tool_input_json: "{}"
}));
console.log(JSON.stringify({ type: "turn.completed", usage: { input_tokens: 42, output_tokens: 9 } }));
`;
fs.writeFileSync(path.join(bin, "codex"), fakeCodex, { mode: 0o755 });

// Match npm's Windows launchers so the test always resolves its fake engines first.
if (process.platform === "win32") {
  for (const name of ["claude", "codex"]) {
    fs.copyFileSync(path.join(bin, name), path.join(bin, name + ".cjs"));
    fs.writeFileSync(path.join(bin, name + ".cmd"), '@node "%~dp0' + name + '.cjs" %*');
  }
}
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
process.env.NODE_ENV = "test";
process.env.DATA_DIR = dir;
process.env.BASE_URL = "http://127.0.0.1:47321";
process.env.BUREAU_LOCAL = "1";
process.env.LOCAL_TOKEN = "test-local-token-123";
process.env.BUREAU_WORKDIR = dir;
process.env.CONTENT_LIBRARY_DIR = path.resolve("vendor/content-creation");
process.env.SKILLS_LIBRARY_DIR = path.resolve("vendor/skills");
delete process.env.AI_FORCE_PROVIDER;

const { buildApp } = await import("../server/app.js");
const { db, one, all } = await import("../server/db.js");
const { seedBuiltinSkills } = await import("../server/agents/builder.js");
const { ensureLocalOwner } = await import("../server/auth/session.js");
const { drain } = await import("../server/agents/runtime.js");
const { refreshEngines } = await import("../server/agents/local-cli.js");

let app: Awaited<ReturnType<typeof buildApp>>;
const H = { cookie: "blocal=test-local-token-123", "x-bureau-csrf": "1" };
async function call(method: string, url: string, payload?: unknown, headers: Record<string, string> = H) {
  const res = await app.inject({ method: method as any, url, payload: payload as any, headers });
  let json: any = null;
  try {
    json = res.json();
  } catch {}
  return { status: res.statusCode, json };
}

before(async () => {
  db();
  seedBuiltinSkills();
  ensureLocalOwner();
  app = await buildApp();
  await refreshEngines();
});

test("no sign-in screen: the desktop window is the owner, other callers are not", async () => {
  const anon = await call("GET", "/api/app/bootstrap", undefined, {});
  assert.equal(anon.status, 401);
  const wrong = await call("GET", "/api/app/bootstrap", undefined, { cookie: "blocal=nope" });
  assert.equal(wrong.status, 401);
  const boot = await call("GET", "/api/app/bootstrap");
  assert.equal(boot.status, 200, JSON.stringify(boot.json));
  assert.equal(boot.json.role, "owner");
  assert.equal(boot.json.app.local, true);
  const noCsrf = await call("POST", "/api/v1/rules", { text: "x x x" }, { cookie: H.cookie });
  assert.equal(noCsrf.status, 403);
});

test("engines: Claude Code found and signed in, Codex found but not signed in", async () => {
  const r = await call("GET", "/api/app/engines");
  const cc = r.json.engines.find((e: any) => e.id === "claude-code");
  const cx = r.json.engines.find((e: any) => e.id === "codex");
  assert.equal(cc.installed, true);
  assert.equal(cc.signedIn, true);
  assert.equal(cx.installed, true);
  assert.equal(cx.signedIn, false);
  assert.equal(r.json.connected, true);
});

test("company setup form writes the brief, ICPs and rules through the connected engine", async () => {
  const form = { business_name: "Northlight Studio", what_you_sell: "Brand videos for clinics", customers: "Dental and physio clinics", never_do: "share patient details" };
  const r = await call("POST", "/api/app/company/brief", { form });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.brief.icps.length, 1);
  const company = await call("GET", "/api/app/company");
  assert.match(company.json.brief.body, /Busy dental clinics/);
  assert.ok(company.json.rules.some((x: any) => /same day/.test(x.body)));
  assert.ok(company.json.rules.some((x: any) => /Never share patient details/.test(x.body)));
});

test("chat commands: help, rule, rules, run, skills and a task queue", async () => {
  // a team so commands have someone to give work to
  const profile = { business_name: "Northlight Studio", what_you_sell: "Brand videos" };
  const plan = await call("POST", "/api/app/onboarding/design", { profile });
  await call("POST", "/api/app/onboarding/apply", { profile, plan: plan.json, routines: [], timezone: "UTC" });

  const help = await call("POST", "/api/app/chat", { text: "/help" });
  assert.equal(help.json.command, "help");
  const conv = help.json.conversationId;
  await call("POST", "/api/app/chat", { text: "/rule Always sign emails as Maya", conversation_id: conv });
  const rules = await call("GET", "/api/v1/rules");
  assert.ok(rules.json.some((r: any) => r.body === "Always sign emails as Maya"));

  const runCmd = await call("POST", "/api/app/chat", { text: "/run echo hello-from-bureau", conversation_id: conv });
  assert.equal(runCmd.json.command, "run");
  await call("POST", "/api/app/chat", { text: "/skills", conversation_id: conv });
  const msgs = await call("GET", `/api/app/conversations/${conv}/messages`);
  const text = msgs.json.messages.map((m: any) => m.content).join("\n");
  assert.match(text, /hello-from-bureau/);
  assert.match(text, /cold-email/);
  assert.match(text, /Commands you can type here/);

  const q = await call("POST", "/api/app/chat", { text: "/tasks\nDraft a welcome email\nList this week's leads", conversation_id: conv });
  assert.equal(q.json.command, "tasks");
  assert.equal(all("SELECT id FROM jobs WHERE conversation_id = ?", conv).length, 2);
});

test("open-source skills are installed with their source and licence", async () => {
  const skills = await call("GET", "/api/v1/skills");
  const lib = skills.json.filter((s: any) => s.source);
  assert.ok(lib.length >= 20, `only ${lib.length} library skills`);
  const ce = lib.find((s: any) => s.slug === "cold-email");
  assert.equal(ce.license, "MIT");
  assert.match(ce.source_url, /github\.com\/coreyhaines31\/marketingskills/);
  assert.match(ce.instructions, /Bureau note/);
});

test("the CEO works through Claude Code: Bureau's tool loop, the CLI as the model", async () => {
  const r = await call("POST", "/api/app/chat", { text: "What are our rules?" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  await drain();
  const job = one<any>("SELECT * FROM jobs WHERE id = ?", r.json.jobId);
  assert.equal(job.status, "done", job.error ?? "");
  assert.match(job.result, /same-day replies/);
  const usage = one<any>("SELECT provider, key_source FROM usage WHERE job_id = ? LIMIT 1", job.id);
  assert.equal(usage.provider, "claude-code");
  assert.equal(usage.key_source, "plan");
});

test("Codex receives a read-only request and returns a structured reply", async () => {
  const { cliAsk } = await import("../server/agents/local-cli.js");
  assert.equal(await cliAsk("codex", "You manage bookings.", "Check the schedule"), "Schedule checked.");
});
