/**
 * Operations for running Bureau as a local agent: house rules the whole team follows,
 * and running commands on the owner's own computer (desktop app only, always with approval for agents).
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { all, insert, one, run } from "../db.js";
import { defineOp } from "./registry.js";
import { id, now, notFound, badRequest, HttpError } from "../util.js";
import { emit, logActivity } from "../services/events.js";
import { config } from "../config.js";

export const commandsEnabled = () => config.local.enabled || process.env.ALLOW_COMMANDS === "1";

export function houseRules(workspaceId: string, limit = 60): { id: string; title: string; body: string }[] {
  return all("SELECT id, title, body FROM knowledge WHERE workspace_id = ? AND tags LIKE '%\"rule\"%' ORDER BY created_at LIMIT ?", workspaceId, limit);
}

defineOp({
  name: "rules.list",
  title: "List house rules",
  description: "The owner's standing rules that every agent follows (tone, limits, what never to do).",
  area: "general",
  access: "read",
  input: z.object({}),
  rest: { method: "GET", path: "/rules" },
  handler: (_i, ctx) => houseRules(ctx.workspaceId, 500),
});

defineOp({
  name: "rules.add",
  title: "Add a house rule",
  description: "Add a standing rule for the whole team. Use only when the owner asks for a rule in their own words.",
  area: "general",
  access: "write",
  input: z.object({ text: z.string().min(3).max(2000), title: z.string().max(120).optional() }),
  rest: { method: "POST", path: "/rules" },
  handler: (i, ctx) => {
    const rid = id("kb");
    const title = i.title?.trim() || (i.text.length > 70 ? i.text.slice(0, 67).trimEnd() + "…" : i.text);
    insert("knowledge", { id: rid, workspace_id: ctx.workspaceId, title, body: i.text.trim(), tags: ["rule"], created_at: now(), updated_at: now() });
    emit(ctx.workspaceId, "record.changed", { type: "rule", id: rid });
    return one("SELECT id, title, body FROM knowledge WHERE id = ?", rid);
  },
});

defineOp({
  name: "rules.delete",
  title: "Remove a house rule",
  description: "Remove a standing rule.",
  area: "general",
  access: "write",
  agent: false,
  input: z.object({ id: z.string() }),
  rest: { method: "DELETE", path: "/rules/:id" },
  handler: (i, ctx) => {
    const r = run("DELETE FROM knowledge WHERE id = ? AND workspace_id = ? AND tags LIKE '%\"rule\"%'", i.id, ctx.workspaceId);
    if (!r.changes) throw notFound("No such rule");
    return { ok: true };
  },
});

function runShell(command: string, cwd: string, timeoutMs: number): Promise<{ exit_code: number | null; stdout: string; stderr: string; timed_out: boolean }> {
  return new Promise((resolve) => {
    const win = process.platform === "win32";
    const child = win
      ? spawn("cmd.exe", ["/d", "/s", "/c", `"${command}"`], { cwd, windowsHide: true, windowsVerbatimArguments: true })
      : spawn("/bin/sh", ["-c", command], { cwd });
    let stdout = "", stderr = "", timedOut = false;
    const cap = (s: string, d: Buffer) => (s.length < 60000 ? s + d.toString() : s);
    child.stdout.on("data", (d) => (stdout = cap(stdout, d)));
    child.stderr.on("data", (d) => (stderr = cap(stderr, d)));
    const t = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.on("error", (e) => {
      clearTimeout(t);
      resolve({ exit_code: null, stdout, stderr: stderr + e.message, timed_out: false });
    });
    child.on("close", (code) => {
      clearTimeout(t);
      const trim = (s: string) => (s.length > 20000 ? s.slice(0, 8000) + "\n…[cut]…\n" + s.slice(-8000) : s);
      resolve({ exit_code: code, stdout: trim(stdout), stderr: trim(stderr), timed_out: timedOut });
    });
  });
}

defineOp({
  name: "system.run_command",
  title: "Run a command on this computer",
  description:
    "Run a shell command on the owner's computer (desktop app only) and get its output. Use for real local work: listing or converting files, running a script the owner asked for, checking a tool's version. Always explain why in `why`. The owner approves each command unless they made commands automatic. Never use it to send messages, move money or delete things the owner didn't ask about.",
  area: "general",
  access: "write",
  approval: "run_commands",
  input: z.object({
    command: z.string().min(1).max(4000),
    cwd: z.string().max(1000).optional().describe("Folder to run in; defaults to the owner's work folder"),
    why: z.string().max(500).optional(),
    timeout_sec: z.number().int().min(1).max(1800).optional(),
  }),
  rest: { method: "POST", path: "/system/run" },
  handler: async (i, ctx) => {
    if (!commandsEnabled()) throw new HttpError(403, "Running commands is only available in the desktop app.", "commands_disabled");
    const cwd = path.resolve(i.cwd || config.local.workDir);
    if (!fs.existsSync(cwd)) throw badRequest(`That folder doesn't exist: ${cwd}`);
    const r = await runShell(i.command, cwd, (i.timeout_sec ?? 120) * 1000);
    logActivity(ctx.workspaceId, ctx.actor, "command.run", undefined, { command: i.command, cwd, exit_code: r.exit_code });
    return { command: i.command, cwd, ...r };
  },
});
