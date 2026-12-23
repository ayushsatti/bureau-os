import { all, one, parseJson, update } from "../db.js";
import { now } from "../util.js";
import { createJob } from "./runtime.js";

/** Minutes east of UTC for a time zone at a given instant. */
function tzOffsetMinutes(tz: string, at: Date): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return Math.round((asUtc - at.getTime()) / 60000);
  } catch {
    return 0;
  }
}

/** Next run time (ISO, UTC) for a routine, computed in the workspace's time zone. */
export function nextRun(cadence: string, hour: number, weekday: number | null, tz: string, from = new Date()): string {
  for (let d = 0; d < 9; d++) {
    const probe = new Date(from.getTime() + d * 86400000);
    const off = tzOffsetMinutes(tz, probe);
    const local = new Date(probe.getTime() + off * 60000);
    const y = local.getUTCFullYear();
    const m = local.getUTCMonth();
    const day = local.getUTCDate();
    const dow = local.getUTCDay();
    if (cadence === "weekdays" && (dow === 0 || dow === 6)) continue;
    if (cadence === "weekly" && weekday !== null && weekday !== undefined && dow !== weekday) continue;
    const candidate = new Date(Date.UTC(y, m, day, hour, 0, 0) - tzOffsetMinutes(tz, new Date(Date.UTC(y, m, day, hour))) * 60000);
    if (candidate.getTime() > from.getTime() + 30000) return candidate.toISOString();
  }
  return new Date(from.getTime() + 86400000).toISOString();
}

let timer: NodeJS.Timeout | null = null;
export function startScheduler() {
  if (timer) return;
  timer = setInterval(runDue, 30000);
  setTimeout(runDue, 3000);
}
export function stopScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}

export function runDue() {
  const due = all<any>("SELECT * FROM schedules WHERE active = 1 AND next_run_at <= ?", now());
  for (const s of due) {
    const ws = one<{ settings: string; subscription_status: string }>("SELECT settings, subscription_status FROM workspaces WHERE id = ?", s.workspace_id);
    const tz = parseJson<any>(ws?.settings, {}).timezone || "UTC";
    update("schedules", s.id, { last_run_at: now(), next_run_at: nextRun(s.cadence, s.hour, s.weekday, tz) });
    if (ws && ["canceled", "unpaid", "locked"].includes(ws.subscription_status)) continue;
    // don't pile up: skip if the same routine is still running
    if (one("SELECT 1 FROM jobs WHERE workspace_id = ? AND title = ? AND status IN ('queued','running','waiting')", s.workspace_id, s.title)) continue;
    createJob({ workspaceId: s.workspace_id, agentId: s.agent_id, title: s.title, brief: `${s.brief}\n\n(This is a scheduled routine.)`, skill: s.skill, origin: "schedule" });
  }
}
