import { all, insert, one, parseJson, run, update } from "../db.js";
import { seedLibrarySkills } from "../content/skills-library.js";
import { id, now } from "../util.js";
import { AREAS, SKILLS, SKILL_AREAS_DEFAULT, presetAreas } from "./templates.js";
import { complete, DEFAULT_MODEL } from "./providers.js";
import { resolveModel, type AgentRow } from "./runtime.js";
import { nextRun } from "./scheduler.js";
import { emit } from "../services/events.js";
import { config } from "../config.js";

/** Keep the global built-in skills in the database in step with the code. */
export function seedBuiltinSkills() {
  seedLibrarySkills();
  for (const s of SKILLS) {
    const row = one<{ id: string; instructions: string; version: number }>("SELECT id, instructions, version FROM skills WHERE workspace_id IS NULL AND slug = ?", s.slug);
    if (!row) insert("skills", { id: id("skl"), workspace_id: null, slug: s.slug, name: s.name, area: s.area, summary: s.summary, instructions: s.instructions, builtin: 1, created_at: now(), updated_at: now() });
    else if (row.instructions !== s.instructions) update("skills", row.id, { name: s.name, area: s.area, summary: s.summary, instructions: s.instructions, version: row.version + 1, updated_at: now() });
  }
}

export interface BusinessProfile {
  business_name: string;
  what_you_sell: string;
  customers?: string;
  week_eaters?: string;
  website?: string;
  voice?: string;
  location?: string;
  goals?: string;
}

export interface TeamPlan {
  app_name: string;
  tagline: string;
  brand_color: string;
  ceo_name: string;
  managers: { area: string; name: string; title: string; focus: string }[];
  knowledge: { title: string; body: string }[];
  first_brief: string;
  routines: string[];
  designed_by: "ai" | "template";
}

const PALETTE = ["#1F5F4F", "#7A3B2E", "#2C4A7A", "#6B4E16", "#4B3B8F", "#7A2E55", "#245C66"];

function templatePlan(p: BusinessProfile): TeamPlan {
  const areas = presetAreas(`${p.what_you_sell} ${p.customers ?? ""} ${p.week_eaters ?? ""}`);
  const first = p.business_name.trim().split(/\s+/)[0] || "My";
  return {
    app_name: `${first} OS`,
    tagline: `Runs the busywork at ${p.business_name}.`,
    brand_color: PALETTE[p.business_name.length % PALETTE.length],
    ceo_name: "Atlas",
    managers: areas.map((a) => ({ area: a, name: AREAS[a].defaultName, title: AREAS[a].title, focus: AREAS[a].mission })),
    knowledge: [
      { title: "What we sell", body: p.what_you_sell },
      ...(p.customers ? [{ title: "Who our customers are", body: p.customers }] : []),
      ...(p.voice ? [{ title: "Brand voice", body: p.voice }] : []),
    ],
    first_brief: `Get to know the business and suggest the three things the team should take off the owner's plate first. The owner said these take up their week: ${p.week_eaters || "(not said)"}.`,
    routines: ["weekly-plan", "weekly-money-summary", "client-replies"],
    designed_by: "template",
  };
}

/** Ask the connected model to design the team; fall back to templates when no model is connected. */
export async function designTeam(workspaceId: string, p: BusinessProfile): Promise<TeamPlan> {
  const fallback = templatePlan(p);
  const probe = { workspace_id: workspaceId, provider: "anthropic", model: "" } as AgentRow;
  const model = resolveModel(probe);
  if ("error" in model || model.provider === "mock") return fallback;
  const prompt = `Design an AI team for this small business. Reply with JSON only, no prose.

Business:
- Name: ${p.business_name}
- Sells: ${p.what_you_sell}
- Customers: ${p.customers ?? ""}
- What eats the owner's week: ${p.week_eaters ?? ""}
- Website: ${p.website ?? ""}
- Voice: ${p.voice ?? ""}
- Location: ${p.location ?? ""}
- Goals: ${p.goals ?? ""}

Available manager areas (pick 3 to 5 that matter most for THIS business): ${Object.entries(AREAS).map(([k, v]) => `${k} (${v.label})`).join(", ")}.
Available routine skills: ${SKILLS.filter((s) => s.schedule).map((s) => s.slug).join(", ")}.

JSON shape:
{"app_name": "short name for their own OS, e.g. '<First word of business> OS'", "tagline": "one line", "brand_color": "#hex, deep and premium, not neon",
 "ceo_name": "a short human first name", "managers": [{"area": "...", "name": "short human first name", "title": "Head of ...", "focus": "one sentence on what they'll do for THIS business"}],
 "knowledge": [{"title": "...", "body": "facts about the business taken ONLY from what's above; no invented prices"}],
 "first_brief": "what the CEO should do first to help this owner, 2-3 sentences",
 "routines": ["3 routine skill slugs most useful here"]}`;
  try {
    const res = await complete({
      provider: model.provider,
      model: model.model || DEFAULT_MODEL[model.provider as "anthropic" | "openai"],
      effort: "low",
      apiKey: model.apiKey,
      system: "You design AI teams for small businesses. Output strictly valid JSON.",
      messages: [{ role: "user", content: [{ type: "text", text: prompt }] }],
      tools: [],
      maxTokens: 4000,
    });
    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    const managers = (Array.isArray(json.managers) ? json.managers : []).filter((m: any) => AREAS[m.area]).slice(0, 5);
    if (!managers.length) return fallback;
    return {
      app_name: String(json.app_name || fallback.app_name).slice(0, 40),
      tagline: String(json.tagline || fallback.tagline).slice(0, 120),
      brand_color: /^#[0-9a-f]{6}$/i.test(json.brand_color) ? json.brand_color : fallback.brand_color,
      ceo_name: String(json.ceo_name || "Atlas").slice(0, 30),
      managers: managers.map((m: any) => ({ area: m.area, name: String(m.name || AREAS[m.area].defaultName).slice(0, 30), title: String(m.title || AREAS[m.area].title).slice(0, 60), focus: String(m.focus || AREAS[m.area].mission).slice(0, 300) })),
      knowledge: (Array.isArray(json.knowledge) ? json.knowledge : fallback.knowledge).slice(0, 8).map((k: any) => ({ title: String(k.title).slice(0, 120), body: String(k.body).slice(0, 4000) })),
      first_brief: String(json.first_brief || fallback.first_brief).slice(0, 1500),
      routines: (Array.isArray(json.routines) ? json.routines : fallback.routines).filter((r: string) => SKILLS.some((s) => s.slug === r && s.schedule)).slice(0, 4),
      designed_by: "ai",
    };
  } catch {
    return fallback;
  }
}

/** Create (or recreate) the team from a plan. */
export function applyTeamPlan(workspaceId: string, p: BusinessProfile, plan: TeamPlan, opts: { routines: string[]; provider?: "anthropic" | "openai"; startFirstJob?: boolean; userId?: string }) {
  const provider = opts.provider ?? (one("SELECT 1 FROM provider_keys WHERE workspace_id = ? AND provider = 'openai'", workspaceId) && !one("SELECT 1 FROM provider_keys WHERE workspace_id = ? AND provider = 'anthropic'", workspaceId) ? "openai" : "anthropic");
  const ws = one<any>("SELECT * FROM workspaces WHERE id = ?", workspaceId);
  const settings = parseJson<any>(ws.settings, {});
  update("workspaces", workspaceId, {
    name: p.business_name,
    profile: p,
    brand: { app_name: plan.app_name, tagline: plan.tagline, color: plan.brand_color, monogram: monogram(plan.app_name) },
    onboarded: 1,
  });

  // only build once; re-running replaces managers but keeps history
  run("UPDATE agents SET active = 0 WHERE workspace_id = ? AND kind = 'manager'", workspaceId);
  let ceo = one<AgentRow>("SELECT * FROM agents WHERE workspace_id = ? AND kind = 'ceo'", workspaceId);
  if (!ceo) {
    const cid = id("agt");
    insert("agents", { id: cid, workspace_id: workspaceId, kind: "ceo", name: plan.ceo_name, title: "Chief Executive", area: "general", color: plan.brand_color, provider, model: DEFAULT_MODEL[provider], effort: "medium", skills: ["weekly-plan"], sort: 0, created_at: now() });
    ceo = one<AgentRow>("SELECT * FROM agents WHERE id = ?", cid)!;
  } else update("agents", ceo.id, { name: plan.ceo_name, color: plan.brand_color });

  plan.managers.forEach((m, i) => {
    const existing = one<AgentRow>("SELECT * FROM agents WHERE workspace_id = ? AND kind = 'manager' AND area = ?", workspaceId, m.area);
    const fields = { name: m.name, title: m.title, instructions: `Focus for ${p.business_name}: ${m.focus}`, active: 1, sort: i + 1, skills: SKILL_AREAS_DEFAULT[m.area] ?? [] };
    if (existing) update("agents", existing.id, fields);
    else insert("agents", { id: id("agt"), workspace_id: workspaceId, parent_id: ceo!.id, kind: "manager", area: m.area, color: AREAS[m.area].color, provider, model: DEFAULT_MODEL[provider], effort: "medium", created_at: now(), ...fields });
  });

  for (const k of plan.knowledge) {
    if (!one("SELECT 1 FROM knowledge WHERE workspace_id = ? AND title = ?", workspaceId, k.title))
      insert("knowledge", { id: id("kb"), workspace_id: workspaceId, title: k.title, body: k.body, tags: ["about"], created_at: now(), updated_at: now() });
  }

  const tz = settings.timezone || "UTC";
  for (const slug of opts.routines) {
    const skill = SKILLS.find((s) => s.slug === slug);
    if (!skill?.schedule) continue;
    const agent = skill.area === "general" ? ceo : one<AgentRow>("SELECT * FROM agents WHERE workspace_id = ? AND kind = 'manager' AND area = ? AND active = 1", workspaceId, skill.area);
    if (!agent || one("SELECT 1 FROM schedules WHERE workspace_id = ? AND skill = ?", workspaceId, slug)) continue;
    insert("schedules", {
      id: id("sch"),
      workspace_id: workspaceId,
      agent_id: agent.id,
      title: skill.name,
      brief: skill.schedule.brief,
      skill: slug,
      cadence: skill.schedule.cadence,
      hour: skill.schedule.hour,
      weekday: skill.schedule.weekday ?? null,
      active: 1,
      next_run_at: nextRun(skill.schedule.cadence, skill.schedule.hour, skill.schedule.weekday ?? null, tz),
      created_at: now(),
    });
  }
  emit(workspaceId, "team.changed", {});
  return { ceo_id: ceo.id, team: all("SELECT id, name, title, area, kind, color FROM agents WHERE workspace_id = ? AND active = 1 AND kind != 'worker' ORDER BY sort", workspaceId) };
}

export function monogram(name: string) {
  const words = name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "B").slice(0, 2)).toUpperCase();
}

export const brandName = () => config.brand.name;
