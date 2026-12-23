/**
 * Routes for the chat-first local agent: AI engines (Claude Code / Codex sign-in on this computer),
 * the company setup form that writes rules and ICPs, and slash commands typed into the chat.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { all, insert, one, parseJson, run, update } from "../db.js";
import { requireCtx, wsSettings } from "./context.js";
import { HttpError, badRequest, id, now, truncate } from "../util.js";
import { config } from "../config.js";
import { ENGINES, engineStatus, isEngine, openTerminal, refreshEngines, type EngineId } from "../agents/local-cli.js";
import { complete } from "../agents/providers.js";
import { createJob, postMessage, resolveModel, kick, type AgentRow } from "../agents/runtime.js";
import { executeOp } from "../ops/registry.js";
import { houseRules } from "../ops/local.js";
import { emit } from "../services/events.js";

/** Ask whichever AI is connected for a one-off answer (no tools). */
export async function askModel(workspaceId: string, system: string, prompt: string): Promise<string> {
  const ceo = one<AgentRow>("SELECT * FROM agents WHERE workspace_id = ? AND kind = 'ceo'", workspaceId) ?? ({ workspace_id: workspaceId, provider: "", model: "" } as AgentRow);
  const m = resolveModel(ceo);
  if ("error" in m) throw new HttpError(409, m.error, "no_model");
  const res = await complete({ provider: m.provider, model: m.model, apiKey: m.apiKey, effort: "medium", system, messages: [{ role: "user", content: [{ type: "text", text: prompt }] }], tools: [], maxTokens: 8000 });
  return res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
}

export function parseJsonLoose<T>(text: string): T | null {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "");
  for (const s of [t, t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)]) {
    try {
      return JSON.parse(s) as T;
    } catch {}
  }
  return null;
}

const companyForm = z.object({
  business_name: z.string().min(1).max(200),
  website: z.string().max(300).optional().default(""),
  what_you_sell: z.string().min(1).max(3000),
  customers: z.string().max(3000).optional().default(""),
  offers_and_prices: z.string().max(3000).optional().default(""),
  location: z.string().max(300).optional().default(""),
  tone: z.string().max(1000).optional().default(""),
  goals: z.string().max(2000).optional().default(""),
  competitors: z.string().max(2000).optional().default(""),
  never_do: z.string().max(2000).optional().default(""),
});
type CompanyForm = z.infer<typeof companyForm>;

interface Brief {
  summary: string;
  positioning: string;
  voice: { tone: string; do: string[]; dont: string[]; sample_line: string };
  icps: { name: string; who: string; pains: string[]; triggers: string[]; where_to_find: string[]; message: string }[];
  offers: string[];
  rules: string[];
  first_tasks: string[];
}

const BRIEF_SYSTEM = `You are a sharp strategist setting up an AI team for a small business. From the owner's form, write their company brief.
Be specific to this business. Use only what the form says or what follows plainly from it; where something is missing, say what to confirm instead of inventing facts, prices or results.
Return JSON only, no prose around it, with exactly these keys:
{"summary": "2-3 sentences: what the business does and for whom",
 "positioning": "one sentence: why customers pick them",
 "voice": {"tone": "how they sound", "do": ["4-6 writing habits"], "dont": ["4-6 things to avoid"], "sample_line": "one example sentence in their voice"},
 "icps": [{"name": "short label", "who": "who they are", "pains": ["3-5"], "triggers": ["2-4 moments they start looking"], "where_to_find": ["2-4 channels"], "message": "the one line that lands with them"}],
 "offers": ["each offer with its price if given"],
 "rules": ["8-12 short standing rules for the AI team, written as instructions, e.g. 'Reply to new enquiries within the same business day'"],
 "first_tasks": ["5 useful first jobs for the team"]}
Give 2 to 4 ICPs.`;

function briefMarkdown(f: CompanyForm, b: Brief) {
  const list = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");
  return `# ${f.business_name}: company brief

${b.summary}

**Positioning:** ${b.positioning}

## Ideal customers
${b.icps.map((i) => `### ${i.name}\n${i.who}\n\n**Pains**\n${list(i.pains)}\n\n**When they start looking**\n${list(i.triggers)}\n\n**Where to find them**\n${list(i.where_to_find)}\n\n**The line that lands:** ${i.message}`).join("\n\n")}

## Voice
${b.voice.tone}

**Do**
${list(b.voice.do)}

**Don't**
${list(b.voice.dont)}

Example: "${b.voice.sample_line}"

## Offers
${list(b.offers)}

## Facts from the owner
- Website: ${f.website || "not given"}
- Location: ${f.location || "not given"}
- Goals: ${f.goals || "not given"}
- Competitors: ${f.competitors || "not given"}
`;
}

export function saveBrief(workspaceId: string, f: CompanyForm, b: Brief) {
  // Re-running setup replaces what setup wrote before, and leaves the owner's own rules and notes alone.
  run("DELETE FROM knowledge WHERE workspace_id = ? AND (tags LIKE '%\"company-brief\"%' OR tags LIKE '%\"from-setup\"%')", workspaceId);
  const t = now();
  insert("knowledge", { id: id("kb"), workspace_id: workspaceId, title: `${f.business_name}: company brief`, body: briefMarkdown(f, b), tags: ["company-brief", "from-setup"], created_at: t, updated_at: t });
  for (const icp of b.icps)
    insert("knowledge", { id: id("kb"), workspace_id: workspaceId, title: `ICP: ${icp.name}`, body: `${icp.who}\n\nPains: ${icp.pains.join("; ")}\nTriggers: ${icp.triggers.join("; ")}\nWhere: ${icp.where_to_find.join("; ")}\nMessage: ${icp.message}`, tags: ["icp", "from-setup"], created_at: t, updated_at: t });
  const rules = [...b.rules, ...f.never_do.split(/\n|;/).map((s) => s.trim()).filter(Boolean).map((s) => (/^never\b/i.test(s) ? s : `Never ${s.replace(/^./, (c) => c.toLowerCase())}`))];
  for (const r of rules.slice(0, 20)) insert("knowledge", { id: id("kb"), workspace_id: workspaceId, title: truncate(r, 70), body: r, tags: ["rule", "from-setup"], created_at: t, updated_at: t });
  const profile = { business_name: f.business_name, what_you_sell: f.what_you_sell, customers: f.customers || b.icps.map((i) => i.name).join(", "), offers: f.offers_and_prices, location: f.location, website: f.website, tone: f.tone || b.voice.tone, goals: f.goals };
  update("workspaces", workspaceId, { name: f.business_name, profile });
  emit(workspaceId, "record.changed", { type: "company" });
  return { rules: houseRules(workspaceId).length, icps: b.icps.length };
}

const HELP = `**Commands you can type here**

- \`/agent <name> <task>\`: give a task straight to one agent, for example \`/agent Iris plan 5 LinkedIn posts\`
- \`/tasks\` then one task per line: queue several jobs at once; the team works on them side by side
- \`/run <command>\`: run a command on this computer and see the output
- \`/rule <text>\`: add a standing rule the whole team follows
- \`/rules\`: list the rules
- \`/skill <name> <task>\`: run a skill, for example \`/skill cold-email write 3 openers for dentists\`
- \`/skills\`: list skills
- \`/engine claude-code\` or \`/engine codex\`: choose which AI does the work
- \`/new\`: start a fresh chat

Anything else goes to your CEO, who plans it and hands it to the right people.`;

/** Handles a chat message that starts with "/". Returns null when it isn't a command. */
export async function handleCommand(opts: { workspaceId: string; userId: string; userName: string; conversationId?: string; text: string; ctx: any }) {
  const m = opts.text.trim().match(/^\/([a-z-]+)(?:\s+([\s\S]*))?$/i);
  if (!m) return null;
  const cmd = m[1].toLowerCase();
  const arg = (m[2] ?? "").trim();
  const known = ["help", "agent", "tasks", "queue", "run", "rule", "rules", "skill", "skills", "engine"];
  if (!known.includes(cmd)) return null;
  const ceo = one<AgentRow>("SELECT * FROM agents WHERE workspace_id = ? AND kind = 'ceo'", opts.workspaceId);
  if (!ceo) throw badRequest("Set up your team first.");
  let convId = opts.conversationId;
  if (!convId) {
    convId = id("conv");
    insert("conversations", { id: convId, workspace_id: opts.workspaceId, agent_id: ceo.id, title: truncate(opts.text, 60), created_at: now(), updated_at: now() });
  }
  postMessage(opts.workspaceId, convId, "user", opts.text, { command: cmd }, opts.userId);
  const note = (content: string, meta: Record<string, unknown> = {}) => postMessage(opts.workspaceId, convId!, "event", content, { kind: "command", ...meta });
  const say = (content: string, meta: Record<string, unknown> = {}) => postMessage(opts.workspaceId, convId!, "assistant", content, { system: true, ...meta });
  const agents = all<AgentRow>("SELECT * FROM agents WHERE workspace_id = ? AND active = 1 AND kind != 'worker' ORDER BY sort", opts.workspaceId);
  const jobFor = (agent: AgentRow, task: string, skill?: string) => {
    const job = createJob({ workspaceId: opts.workspaceId, agentId: agent.id, title: truncate(task, 120), brief: `${opts.userName} asks you directly:\n${task}`, conversationId: convId, skill: skill ?? null, origin: "owner", createdBy: opts.userId });
    return job;
  };

  switch (cmd) {
    case "help":
      say(HELP);
      break;
    case "agent": {
      const [name, ...rest] = arg.split(/\s+/);
      const task = rest.join(" ").trim();
      const agent = agents.find((a) => a.name.toLowerCase() === (name ?? "").toLowerCase() || a.area === (name ?? "").toLowerCase());
      if (!agent || !task) {
        say(`Who should do it? Type \`/agent <name> <task>\`. Your team: ${agents.map((a) => a.name).join(", ")}.`);
        break;
      }
      const job = jobFor(agent, task);
      note(`Started ${agent.name} on: ${truncate(task, 120)}`, { kind: "delegated", job_id: job.id });
      break;
    }
    case "tasks":
    case "queue": {
      const lines = arg.split(/\r?\n/).map((l) => l.replace(/^[-*\d.)\s]+/, "").trim()).filter(Boolean);
      if (!lines.length) {
        say("Put each task on its own line after `/tasks`, for example:\n\n```\n/tasks\nReply to new enquiries\nDraft this week's newsletter\nList unpaid invoices\n```");
        break;
      }
      const jobs = lines.slice(0, 20).map((l) => jobFor(ceo, l));
      note(`Queued ${jobs.length} task${jobs.length === 1 ? "" : "s"} for ${ceo.name}: ${lines.slice(0, 20).map((l) => truncate(l, 60)).join(" · ")}`, { kind: "delegated", job_ids: jobs.map((j) => j.id) });
      break;
    }
    case "run": {
      if (!arg) {
        say("Type the command after `/run`, for example `/run dir` or `/run node --version`.");
        break;
      }
      const r: any = await executeOp("system.run_command", { command: arg, why: "Typed by the owner in chat" }, { ...opts.ctx, via: "ui" });
      const out = [r.stdout, r.stderr].filter((s: string) => s && s.trim()).join("\n").trim() || "(no output)";
      say(`\`$ ${arg}\`  ·  exit ${r.exit_code ?? "?"}${r.timed_out ? " (stopped: took too long)" : ""}\n\n\`\`\`\n${out}\n\`\`\``, { kind: "command_output", cwd: r.cwd });
      break;
    }
    case "rule": {
      if (!arg) {
        say("Type the rule after `/rule`, for example `/rule Always reply to customers within 4 hours`.");
        break;
      }
      await executeOp("rules.add", { text: arg }, { ...opts.ctx, via: "ui" });
      note(`New rule for the whole team: ${truncate(arg, 140)}`, { kind: "finished" });
      break;
    }
    case "rules": {
      const rules = houseRules(opts.workspaceId, 200);
      say(rules.length ? `**House rules (${rules.length})**\n\n${rules.map((r, i) => `${i + 1}. ${r.body}`).join("\n")}` : "No rules yet. Add one with `/rule <text>`.");
      break;
    }
    case "skill": {
      const [slug, ...rest] = arg.split(/\s+/);
      const task = rest.join(" ").trim();
      const skill = one<{ slug: string; name: string; area: string }>("SELECT slug, name, area FROM skills WHERE (workspace_id = ? OR workspace_id IS NULL) AND (slug = ? OR lower(name) = lower(?)) AND enabled = 1 ORDER BY workspace_id IS NULL LIMIT 1", opts.workspaceId, slug ?? "", (slug ?? "").replace(/-/g, " "));
      if (!skill || !task) {
        say("Type `/skill <name> <task>`. See them all with `/skills`.");
        break;
      }
      const agent = agents.find((a) => a.kind === "manager" && a.area === skill.area) ?? ceo;
      const job = jobFor(agent, task, skill.slug);
      note(`${agent.name} is using the ${skill.name} skill on: ${truncate(task, 100)}`, { kind: "delegated", job_id: job.id });
      break;
    }
    case "skills": {
      const skills = all<{ slug: string; name: string; source: string | null }>("SELECT slug, name, source FROM skills WHERE (workspace_id = ? OR workspace_id IS NULL) AND enabled = 1 ORDER BY name", opts.workspaceId);
      say(`**${skills.length} skills**\n\n${skills.map((s) => `- \`${s.slug}\` ${s.name}${s.source ? " (open source)" : ""}`).join("\n")}`);
      break;
    }
    case "engine": {
      const want = arg.toLowerCase();
      if (!["claude-code", "codex", "auto", "anthropic", "openai"].includes(want)) {
        say("Choose `/engine claude-code`, `/engine codex` or `/engine auto`.");
        break;
      }
      const s = wsSettings(opts.workspaceId);
      update("workspaces", opts.workspaceId, { settings: { ...s, engine: want } });
      note(`The team now works with ${isEngine(want) ? ENGINES[want].label : want === "auto" ? "whichever AI is connected" : want}.`, { kind: "finished" });
      break;
    }
  }
  kick();
  return { conversationId: convId, command: cmd };
}

export async function localRoutes(app: FastifyInstance) {
  app.get("/api/app/engines", async (req) => {
    const ctx = requireCtx(req);
    const engines = await Promise.all((Object.keys(ENGINES) as EngineId[]).map((e) => engineStatus(e)));
    const keys = all<{ provider: string }>("SELECT provider FROM provider_keys WHERE workspace_id = ?", ctx.workspaceId).map((k) => k.provider);
    return { local: config.local.enabled, preferred: wsSettings(ctx.workspaceId).engine ?? "auto", engines, api_keys: keys, connected: engines.some((e) => e.signedIn) || keys.length > 0 };
  });

  app.post<{ Params: { id: string } }>("/api/app/engines/:id/refresh", async (req) => {
    requireCtx(req);
    if (!isEngine(req.params.id)) throw badRequest("Unknown engine");
    return engineStatus(req.params.id, true);
  });

  app.post<{ Params: { id: string; action: string } }>("/api/app/engines/:id/:action", async (req) => {
    requireCtx(req, { minRole: "owner" });
    const e = req.params.id;
    if (!isEngine(e)) throw badRequest("Unknown engine");
    if (!config.local.enabled) throw new HttpError(403, "Engines run on the owner's computer. Use the desktop app to connect them.", "not_local");
    if (req.params.action === "login") return openTerminal(e, "login");
    if (req.params.action === "install") return openTerminal(e, "install");
    if (req.params.action === "test") {
      const { cliAsk } = await import("../agents/local-cli.js");
      try {
        const reply = await cliAsk(e, "You are checking that a connection works.", "Reply with exactly: Ready.");
        return { ok: true, reply: reply.slice(0, 200) };
      } catch (err: any) {
        return { ok: false, reply: String(err?.message ?? err) };
      }
    }
    throw badRequest("Unknown action");
  });

  app.patch("/api/app/engines/preferred", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin" });
    const b = z.object({ engine: z.enum(["auto", "claude-code", "codex", "anthropic", "openai"]) }).parse(req.body);
    update("workspaces", ctx.workspaceId, { settings: { ...wsSettings(ctx.workspaceId), engine: b.engine } });
    return { ok: true, engine: b.engine };
  });

  app.post("/api/app/company/brief", async (req) => {
    const ctx = requireCtx(req, { minRole: "admin" });
    const f = companyForm.parse((req.body as any)?.form ?? req.body);
    const prompt = `The owner's form:\n${Object.entries(f).filter(([, v]) => v).map(([k, v]) => `- ${k.replace(/_/g, " ")}: ${v}`).join("\n")}`;
    const text = await askModel(ctx.workspaceId, BRIEF_SYSTEM, prompt);
    const b = parseJsonLoose<Brief>(text);
    if (!b || !Array.isArray(b.icps) || !Array.isArray(b.rules)) throw new HttpError(502, "The AI's answer couldn't be read. Try again.", "bad_brief");
    const clean: Brief = {
      summary: String(b.summary ?? ""),
      positioning: String(b.positioning ?? ""),
      voice: { tone: String(b.voice?.tone ?? f.tone ?? ""), do: (b.voice?.do ?? []).map(String), dont: (b.voice?.dont ?? []).map(String), sample_line: String(b.voice?.sample_line ?? "") },
      icps: b.icps.slice(0, 4).map((i) => ({ name: String(i.name ?? "Customer"), who: String(i.who ?? ""), pains: (i.pains ?? []).map(String), triggers: (i.triggers ?? []).map(String), where_to_find: (i.where_to_find ?? []).map(String), message: String(i.message ?? "") })),
      offers: (b.offers ?? []).map(String),
      rules: b.rules.map(String).filter(Boolean).slice(0, 14),
      first_tasks: (b.first_tasks ?? []).map(String).slice(0, 6),
    };
    const saved = saveBrief(ctx.workspaceId, f, clean);
    return { brief: clean, saved, profile: { business_name: f.business_name, what_you_sell: f.what_you_sell, customers: f.customers, week_eaters: f.goals } };
  });

  app.get("/api/app/company", async (req) => {
    const ctx = requireCtx(req);
    const brief = one("SELECT id, title, body, updated_at FROM knowledge WHERE workspace_id = ? AND tags LIKE '%\"company-brief\"%' ORDER BY updated_at DESC LIMIT 1", ctx.workspaceId);
    const icps = all("SELECT id, title, body FROM knowledge WHERE workspace_id = ? AND tags LIKE '%\"icp\"%' ORDER BY created_at", ctx.workspaceId);
    return { brief: brief ?? null, icps, rules: houseRules(ctx.workspaceId, 200), profile: parseJson(one<{ profile: string }>("SELECT profile FROM workspaces WHERE id = ?", ctx.workspaceId)?.profile, {}) };
  });

  if (config.local.enabled) {
    void refreshEngines();
    setInterval(() => void refreshEngines(), 60000).unref();
  }
}
