import { z } from "zod";
import { all, insert, one, parseJson, run, update } from "../db.js";
import { defineOp } from "../ops/registry.js";
import { id, now, notFound, badRequest, forbidden } from "../util.js";
import { emit, logActivity } from "../services/events.js";
import { createJob, cancelJob, retryJob, answerQuestionForJob, type AgentRow, type JobRow } from "./runtime.js";
import { executeOp } from "../ops/registry.js";
import { hydrate } from "../ops/business.js";
import { nextRun } from "./scheduler.js";
import { AREAS } from "./templates.js";

const limit = z.number().int().min(1).max(200).optional();
const agentOut = (a: AgentRow | undefined) => (a ? { ...a, skills: parseJson(a.skills, []), active: !!a.active } : a);

// ---------------------------------------------------------------- team
defineOp({
  name: "team.list",
  title: "List the team",
  description: "The AI team: the CEO and the managers, with their areas, models and skills.",
  area: "team",
  access: "read",
  input: z.object({ include_workers: z.boolean().optional() }),
  rest: { method: "GET", path: "/team" },
  handler: ({ include_workers }, ctx) =>
    all<AgentRow>(`SELECT * FROM agents WHERE workspace_id = ? ${include_workers ? "" : "AND kind != 'worker'"} ORDER BY kind = 'worker', sort, created_at`, ctx.workspaceId).map(agentOut),
});
defineOp({
  name: "team.update",
  title: "Change a team member",
  description: "Rename an agent, give it standing instructions, change its model or switch it off.",
  area: "team",
  access: "write",
  agent: false,
  input: z.object({
    id: z.string(),
    name: z.string().min(1).max(60).optional(),
    title: z.string().max(80).optional(),
    instructions: z.string().max(10000).optional(),
    memory: z.string().max(4000).optional(),
    provider: z.enum(["anthropic", "openai"]).optional(),
    model: z.string().max(80).optional(),
    effort: z.enum(["low", "medium", "high"]).optional(),
    skills: z.array(z.string()).optional(),
    active: z.boolean().optional(),
  }),
  rest: { method: "PATCH", path: "/team/:id" },
  handler: ({ id: aid, ...f }, ctx) => {
    if (ctx.role === "member") throw forbidden("Only admins can change the team.");
    const a = one<AgentRow>("SELECT * FROM agents WHERE id = ? AND workspace_id = ?", aid, ctx.workspaceId);
    if (!a) throw notFound("No such agent");
    if (a.kind === "ceo" && f.active === false) throw badRequest("The CEO can't be switched off.");
    update("agents", aid, f);
    if (f.provider || f.model) run("UPDATE agents SET provider = COALESCE(?, provider), model = COALESCE(?, model) WHERE parent_id = ? AND kind = 'worker'", f.provider ?? null, f.model ?? null, aid);
    logActivity(ctx.workspaceId, ctx.actor, "team.updated", { type: "agent", id: aid });
    emit(ctx.workspaceId, "team.changed", {});
    return agentOut(one<AgentRow>("SELECT * FROM agents WHERE id = ?", aid));
  },
});
defineOp({
  name: "team.create_manager",
  title: "Add a manager",
  description: "Add a manager for another part of the business.",
  area: "team",
  access: "write",
  agent: false,
  input: z.object({ name: z.string().min(1).max(60), area: z.string().min(1).max(40), title: z.string().max(80).optional(), instructions: z.string().max(10000).optional(), skills: z.array(z.string()).optional() }),
  rest: { method: "POST", path: "/team" },
  handler: (i, ctx) => {
    if (ctx.role === "member") throw forbidden("Only admins can change the team.");
    const ceo = one<AgentRow>("SELECT * FROM agents WHERE workspace_id = ? AND kind = 'ceo'", ctx.workspaceId);
    const aid = id("agt");
    const preset = AREAS[i.area];
    insert("agents", {
      id: aid,
      workspace_id: ctx.workspaceId,
      parent_id: ceo?.id ?? null,
      kind: "manager",
      name: i.name,
      title: i.title ?? preset?.title ?? `Head of ${i.area}`,
      area: i.area,
      color: preset?.color ?? "#3D5A80",
      instructions: i.instructions ?? "",
      provider: ceo?.provider ?? "anthropic",
      model: ceo?.model ?? "",
      skills: i.skills ?? [],
      sort: (one<{ n: number }>("SELECT COUNT(*) n FROM agents WHERE workspace_id = ?", ctx.workspaceId)?.n ?? 0) + 1,
      created_at: now(),
    });
    emit(ctx.workspaceId, "team.changed", {});
    return agentOut(one<AgentRow>("SELECT * FROM agents WHERE id = ?", aid));
  },
});

// ---------------------------------------------------------------- jobs
const jobOut = (j: any) => {
  if (!j) return j;
  const { transcript, pending, ...rest } = j;
  return rest;
};
defineOp({
  name: "jobs.create",
  title: "Give the team work",
  description: "Assign work to the CEO (default) or a specific manager. They plan it, do it and report back. Returns the job id; check it with jobs.get.",
  area: "team",
  access: "write",
  input: z.object({
    title: z.string().min(1).max(200),
    brief: z.string().min(1).max(20000).describe("What you want done, with all the context needed"),
    agent_id: z.string().optional().describe("Defaults to the CEO"),
    skill: z.string().optional(),
  }),
  rest: { method: "POST", path: "/jobs" },
  handler: (i, ctx) => {
    const agent = i.agent_id
      ? one<AgentRow>("SELECT * FROM agents WHERE id = ? AND workspace_id = ?", i.agent_id, ctx.workspaceId)
      : one<AgentRow>("SELECT * FROM agents WHERE workspace_id = ? AND kind = 'ceo'", ctx.workspaceId);
    if (!agent) throw notFound("No such agent (has the team been set up?)");
    const job = createJob({ workspaceId: ctx.workspaceId, agentId: agent.id, title: i.title, brief: i.brief, skill: i.skill ?? null, origin: ctx.via, createdBy: ctx.actor.id ?? null });
    logActivity(ctx.workspaceId, ctx.actor, "job.created", { type: "job", id: job.id }, { title: i.title, via: ctx.via });
    return jobOut(job);
  },
});
defineOp({
  name: "jobs.list",
  title: "List work",
  description: "Work the team has done or is doing. Status: queued, running, waiting, blocked, done, failed, cancelled.",
  area: "team",
  access: "read",
  input: z.object({ status: z.string().optional(), agent_id: z.string().optional(), top_level: z.boolean().optional().describe("Only work not started by another agent"), limit }),
  rest: { method: "GET", path: "/jobs" },
  handler: ({ status, agent_id, top_level, limit }, ctx) => {
    const where = ["j.workspace_id = ?"];
    const p: unknown[] = [ctx.workspaceId];
    if (status) {
      const list = status.split(",");
      where.push(`j.status IN (${list.map(() => "?").join(",")})`);
      p.push(...list);
    }
    if (agent_id) (where.push("j.agent_id = ?"), p.push(agent_id));
    if (top_level) where.push("j.parent_job_id IS NULL");
    return all(
      `SELECT j.id, j.agent_id, j.parent_job_id, j.conversation_id, j.skill, j.title, j.status, j.result, j.error, j.turns, j.revisions, j.origin, j.cost_usd, j.created_at, j.started_at, j.finished_at, j.updated_at,
              a.name AS agent_name, a.kind AS agent_kind, a.area AS agent_area, a.color AS agent_color,
              (SELECT COUNT(*) FROM jobs c WHERE c.parent_job_id = j.id) AS children
       FROM jobs j JOIN agents a ON a.id = j.agent_id WHERE ${where.join(" AND ")} ORDER BY j.created_at DESC LIMIT ?`,
      ...p,
      limit ?? 60,
    );
  },
});
defineOp({
  name: "jobs.get",
  title: "Check on a piece of work",
  description: "A job with its status, result, steps and the jobs it started.",
  area: "team",
  access: "read",
  input: z.object({ id: z.string() }),
  rest: { method: "GET", path: "/jobs/:id" },
  handler: ({ id: jid }, ctx) => {
    const j = one<JobRow>("SELECT * FROM jobs WHERE id = ? AND workspace_id = ?", jid, ctx.workspaceId);
    if (!j) throw notFound("No such job");
    const agent = agentOut(one<AgentRow>("SELECT * FROM agents WHERE id = ?", j.agent_id));
    return {
      ...jobOut(j),
      agent: agent ? { id: agent.id, name: agent.name, kind: agent.kind, area: agent.area, color: agent.color } : null,
      steps: all("SELECT kind, name, detail, created_at FROM job_steps WHERE job_id = ? ORDER BY created_at", jid),
      children: all(
        "SELECT j.id, j.title, j.status, j.result, j.revisions, j.cost_usd, a.name AS agent_name, a.color AS agent_color FROM jobs j JOIN agents a ON a.id = j.agent_id WHERE parent_job_id = ? ORDER BY j.created_at",
        jid,
      ),
      questions: all("SELECT id, title, status, answer FROM questions WHERE job_id = ?", jid),
      documents: all("SELECT id, title FROM documents WHERE job_id = ?", jid),
    };
  },
});
defineOp({
  name: "jobs.cancel",
  title: "Stop a piece of work",
  description: "Stop a job and everything it started.",
  area: "team",
  access: "write",
  input: z.object({ id: z.string() }),
  rest: { method: "POST", path: "/jobs/:id/cancel" },
  handler: ({ id: jid }, ctx) => {
    if (!one("SELECT 1 FROM jobs WHERE id = ? AND workspace_id = ?", jid, ctx.workspaceId)) throw notFound("No such job");
    cancelJob(jid, ctx.actor);
    return { cancelled: jid };
  },
});
defineOp({
  name: "jobs.retry",
  title: "Retry a piece of work",
  description: "Restart a job that failed or was blocked (for example after adding a key or raising the budget).",
  area: "team",
  access: "write",
  agent: false,
  input: z.object({ id: z.string() }),
  rest: { method: "POST", path: "/jobs/:id/retry" },
  handler: ({ id: jid }, ctx) => {
    if (!one("SELECT 1 FROM jobs WHERE id = ? AND workspace_id = ?", jid, ctx.workspaceId)) throw notFound("No such job");
    retryJob(jid);
    return { retried: jid };
  },
});

// ---------------------------------------------------------------- questions (decision cards)
defineOp({
  name: "questions.list",
  title: "Decisions waiting for the owner",
  description: "Question and approval cards. Status: open, answered, expired.",
  area: "team",
  access: "read",
  input: z.object({ status: z.enum(["open", "answered", "expired"]).optional(), limit }),
  rest: { method: "GET", path: "/questions" },
  handler: ({ status, limit }, ctx) =>
    all(
      `SELECT q.*, a.name AS agent_name, a.color AS agent_color FROM questions q LEFT JOIN agents a ON a.id = q.agent_id WHERE q.workspace_id = ? ${status ? "AND q.status = ?" : ""} ORDER BY q.status = 'open' DESC, q.created_at DESC LIMIT ?`,
      ...(status ? [ctx.workspaceId, status, limit ?? 50] : [ctx.workspaceId, limit ?? 50]),
    ).map((r) => hydrate(r as any)),
});
defineOp({
  name: "questions.answer",
  title: "Answer a decision card",
  description: "Answer a question (pick an option id or write an answer) or approve/decline an action. Only people can answer; agents and API keys can't approve their own actions.",
  area: "team",
  access: "write",
  input: z.object({ id: z.string(), option: z.string().optional().describe("Option id, e.g. approve / decline / opt1"), text: z.string().max(5000).optional() }),
  rest: { method: "POST", path: "/questions/:id/answer" },
  handler: async ({ id: qid, option, text }, ctx) => {
    if (ctx.via !== "ui") throw forbidden("Decisions are answered by a person in the app.");
    const q = one<any>("SELECT * FROM questions WHERE id = ? AND workspace_id = ?", qid, ctx.workspaceId);
    if (!q) throw notFound("No such question");
    if (q.status !== "open") throw badRequest("This question was already answered.");
    const options = parseJson<{ id: string; label: string }[]>(q.options, []);
    const chosen = options.find((o) => o.id === option);
    const label = chosen?.label ?? text ?? "";
    if (!label) throw badRequest("Pick an option or write an answer.");
    let actionResult: unknown = null;
    if (q.kind === "approval") {
      const action = parseJson<{ op: string; input: unknown }>(q.action, null as any);
      if (option === "approve" && action) {
        try {
          actionResult = await executeOp(action.op, action.input, { ...ctx, approved: true, agentId: q.agent_id ?? undefined, jobId: q.job_id ?? undefined });
        } catch (e: any) {
          actionResult = { error: e?.message ?? String(e) };
        }
      }
    }
    update("questions", qid, { status: "answered", answer: JSON.stringify({ option: option ?? null, label, text: text ?? null, result: actionResult }), answered_by: ctx.actor.id ?? null, answered_at: now() });
    logActivity(ctx.workspaceId, ctx.actor, q.kind === "approval" ? (option === "approve" ? "approval.approved" : "approval.declined") : "question.answered", { type: "question", id: qid }, { label });
    emit(ctx.workspaceId, "question.answered", { id: qid });
    if (q.kind !== "approval") answerQuestionForJob(qid, text && chosen ? `${chosen.label}. Note from the owner: ${text}` : label);
    else if (q.job_id) {
      const job = one<JobRow>("SELECT conversation_id FROM jobs WHERE id = ?", q.job_id);
      // tell the conversation what happened
      let conv = job?.conversation_id ?? null;
      if (!conv) {
        const root = one<{ conversation_id: string | null }>(
          "WITH RECURSIVE up(id, parent_job_id, conversation_id) AS (SELECT id, parent_job_id, conversation_id FROM jobs WHERE id = ? UNION ALL SELECT j.id, j.parent_job_id, j.conversation_id FROM jobs j JOIN up ON j.id = up.parent_job_id) SELECT conversation_id FROM up WHERE conversation_id IS NOT NULL LIMIT 1",
          q.job_id,
        );
        conv = root?.conversation_id ?? null;
      }
      if (conv) {
        const { postMessage } = await import("./runtime.js");
        postMessage(ctx.workspaceId, conv, "event", `${option === "approve" ? "Approved" : "Declined"}: ${q.title}`, { kind: "approval", question_id: qid });
      }
    }
    return { answered: qid, label, result: actionResult };
  },
});

// ---------------------------------------------------------------- skills
defineOp({
  name: "skills.list",
  title: "List skills",
  description: "Skills the team knows (built in and the business's own).",
  area: "team",
  access: "read",
  input: z.object({}),
  rest: { method: "GET", path: "/skills" },
  handler: (_i, ctx) => {
    const rows = all<any>("SELECT * FROM skills WHERE workspace_id IS NULL OR workspace_id = ? ORDER BY area, name", ctx.workspaceId);
    const bySlug = new Map<string, any>();
    for (const r of rows) if (!bySlug.has(r.slug) || r.workspace_id) bySlug.set(r.slug, { ...r, builtin: !!r.builtin, enabled: !!r.enabled, customized: !!(r.workspace_id && r.builtin) });
    return [...bySlug.values()];
  },
});
defineOp({
  name: "skills.create",
  title: "Write a new skill",
  description: "Teach the team a new skill in plain words.",
  area: "team",
  access: "write",
  agent: false,
  input: z.object({ name: z.string().min(1).max(80), area: z.string().max(40).optional(), summary: z.string().max(300).optional(), instructions: z.string().min(1).max(20000) }),
  rest: { method: "POST", path: "/skills" },
  handler: (i, ctx) => {
    const slug = i.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    if (one("SELECT 1 FROM skills WHERE workspace_id = ? AND slug = ?", ctx.workspaceId, slug)) throw badRequest("A skill with that name already exists.");
    const sid = id("skl");
    insert("skills", { id: sid, workspace_id: ctx.workspaceId, slug, name: i.name, area: i.area ?? "general", summary: i.summary ?? "", instructions: i.instructions, builtin: 0, created_at: now(), updated_at: now() });
    return one("SELECT * FROM skills WHERE id = ?", sid);
  },
});
defineOp({
  name: "skills.update",
  title: "Edit a skill",
  description: "Change a skill's instructions or switch it off. Editing a built-in skill makes your own copy.",
  area: "team",
  access: "write",
  agent: false,
  input: z.object({ slug: z.string(), name: z.string().optional(), summary: z.string().optional(), instructions: z.string().max(20000).optional(), enabled: z.boolean().optional() }),
  rest: { method: "PATCH", path: "/skills/:slug" },
  handler: ({ slug, ...f }, ctx) => {
    let own = one<any>("SELECT * FROM skills WHERE workspace_id = ? AND slug = ?", ctx.workspaceId, slug);
    if (!own) {
      const base = one<any>("SELECT * FROM skills WHERE workspace_id IS NULL AND slug = ?", slug);
      if (!base) throw notFound("No such skill");
      const sid = id("skl");
      insert("skills", { ...base, id: sid, workspace_id: ctx.workspaceId, created_at: now(), updated_at: now() });
      own = one("SELECT * FROM skills WHERE id = ?", sid);
    }
    update("skills", own.id, { ...f, updated_at: now(), version: own.version + 1 });
    return one("SELECT * FROM skills WHERE id = ?", own.id);
  },
});

// ---------------------------------------------------------------- schedules (routines)
const scheduleFields = {
  agent_id: z.string(),
  title: z.string().min(1).max(200),
  brief: z.string().min(1).max(10000),
  skill: z.string().optional().nullable(),
  cadence: z.enum(["daily", "weekdays", "weekly"]),
  hour: z.number().int().min(0).max(23),
  weekday: z.number().int().min(0).max(6).optional().nullable().describe("0 = Sunday, for weekly"),
  active: z.boolean().optional(),
};
function tzOf(ws: string) {
  return parseJson<any>(one<{ settings: string }>("SELECT settings FROM workspaces WHERE id = ?", ws)?.settings, {}).timezone || "UTC";
}
defineOp({
  name: "schedules.list",
  title: "List routines",
  description: "Work the team does on a schedule (e.g. chase deposits every morning).",
  area: "team",
  access: "read",
  input: z.object({}),
  rest: { method: "GET", path: "/schedules" },
  handler: (_i, ctx) => all("SELECT s.*, a.name AS agent_name FROM schedules s JOIN agents a ON a.id = s.agent_id WHERE s.workspace_id = ? ORDER BY s.created_at", ctx.workspaceId).map((r: any) => ({ ...r, active: !!r.active })),
});
defineOp({
  name: "schedules.create",
  title: "Add a routine",
  description: "Have an agent do something on a schedule.",
  area: "team",
  access: "write",
  input: z.object(scheduleFields),
  rest: { method: "POST", path: "/schedules" },
  handler: (i, ctx) => {
    if (!one("SELECT 1 FROM agents WHERE id = ? AND workspace_id = ?", i.agent_id, ctx.workspaceId)) throw notFound("No such agent");
    const sid = id("sch");
    insert("schedules", { id: sid, workspace_id: ctx.workspaceId, ...i, skill: i.skill ?? null, weekday: i.weekday ?? null, active: i.active ?? true, next_run_at: nextRun(i.cadence, i.hour, i.weekday ?? null, tzOf(ctx.workspaceId)), created_at: now() });
    return one("SELECT * FROM schedules WHERE id = ?", sid);
  },
});
defineOp({
  name: "schedules.update",
  title: "Change a routine",
  description: "Turn a routine on or off or change when it runs.",
  area: "team",
  access: "write",
  input: z.object({ id: z.string(), ...Object.fromEntries(Object.entries(scheduleFields).map(([k, v]) => [k, (v as z.ZodType).optional()])) } as any),
  rest: { method: "PATCH", path: "/schedules/:id" },
  handler: (i: any, ctx) => {
    const s = one<any>("SELECT * FROM schedules WHERE id = ? AND workspace_id = ?", i.id, ctx.workspaceId);
    if (!s) throw notFound("No such routine");
    const { id: sid, ...f } = i;
    const merged = { ...s, ...f };
    update("schedules", sid, { ...f, next_run_at: nextRun(merged.cadence, merged.hour, merged.weekday, tzOf(ctx.workspaceId)) });
    return one("SELECT * FROM schedules WHERE id = ?", sid);
  },
});
defineOp({
  name: "schedules.delete",
  title: "Delete a routine",
  description: "Delete a routine.",
  area: "team",
  access: "write",
  input: z.object({ id: z.string() }),
  rest: { method: "DELETE", path: "/schedules/:id" },
  handler: ({ id: sid }, ctx) => {
    run("DELETE FROM schedules WHERE id = ? AND workspace_id = ?", sid, ctx.workspaceId);
    return { deleted: sid };
  },
});
