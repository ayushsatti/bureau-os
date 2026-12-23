/**
 * Local engines: Claude Code and Codex, the official command-line agents, signed in on this computer.
 * Bureau never sees the user's credentials: each CLI keeps its own sign-in, and Bureau only runs it.
 *
 * Bureau keeps its own agent loop (CEO → managers → workers, approvals, budgets) and uses the CLI as the
 * model for each turn: the CLI gets Bureau's system prompt and transcript, its own built-in tools are
 * switched off, and it must answer in a fixed JSON shape (reply, or call one of Bureau's tools).
 */
import { spawn, execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { config } from "../config.js";
import type { Block, CompletionRequest, CompletionResult, ToolDef } from "./providers.js";
import { ProviderError } from "./providers.js";

export type EngineId = "claude-code" | "codex";
export const ENGINES: Record<EngineId, { label: string; bin: string; npmPackage: string; vendor: string; models: { id: string; label: string }[]; signInHelp: string }> = {
  "claude-code": {
    label: "Claude Code",
    bin: "claude",
    npmPackage: "@anthropic-ai/claude-code",
    vendor: "Anthropic",
    models: [
      { id: "default", label: "Your plan's default" },
      { id: "opus", label: "Opus" },
      { id: "sonnet", label: "Sonnet" },
      { id: "haiku", label: "Haiku (fastest)" },
    ],
    signInHelp: "Sign in with your Claude account (Pro, Max, Team or Enterprise) or an Anthropic Console account.",
  },
  codex: {
    label: "Codex",
    bin: "codex",
    npmPackage: "@openai/codex",
    vendor: "OpenAI",
    models: [{ id: "default", label: "Your plan's default" }],
    signInHelp: "Sign in with your ChatGPT account (Plus, Pro, Business or Enterprise) or an OpenAI API key.",
  },
};
export const isEngine = (p: string): p is EngineId => p === "claude-code" || p === "codex";

const IS_WIN = process.platform === "win32";

function run(cmd: string, args: string[], opts: { input?: string; cwd?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv } = {}): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, { cwd: opts.cwd, env: { ...process.env, ...opts.env }, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    } catch (e: any) {
      return resolve({ code: -1, stdout: "", stderr: String(e?.message ?? e) });
    }
    let stdout = "", stderr = "";
    const t = setTimeout(() => child.kill("SIGTERM"), opts.timeoutMs ?? 120000);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => {
      clearTimeout(t);
      resolve({ code: -1, stdout, stderr: stderr + String(e.message) });
    });
    child.on("close", (code) => {
      clearTimeout(t);
      resolve({ code: code ?? -1, stdout, stderr });
    });
    if (opts.input !== undefined) child.stdin.end(opts.input);
    else child.stdin.end();
  });
}

const which = (name: string) =>
  new Promise<string[]>((resolve) => {
    execFile(IS_WIN ? "where" : "which", IS_WIN ? [name] : ["-a", name], { windowsHide: true }, (err, out) => resolve(err ? [] : out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)));
  });

export interface Resolved {
  cmd: string;
  prefix: string[];
  /** Set when Bureau's own runtime (Electron) runs the CLI's script because Node.js isn't on PATH. */
  env?: NodeJS.ProcessEnv;
  path: string;
}

/**
 * Finds how to start a CLI without a shell. On Windows, npm installs a .cmd shim, which Node can't start
 * directly; we read the shim to find the JavaScript entry and run it with Node instead.
 */
export async function resolveCli(bin: string): Promise<Resolved | null> {
  const home = os.homedir();
  const extra = IS_WIN
    ? [path.join(home, ".local", "bin", `${bin}.exe`), path.join(process.env.APPDATA ?? "", "npm", `${bin}.cmd`)]
    : [path.join(home, ".local", "bin", bin), path.join(home, ".claude", "local", bin), `/usr/local/bin/${bin}`, `/opt/homebrew/bin/${bin}`];
  const found = [...(await which(bin)), ...extra.filter((p) => p && fs.existsSync(p))];
  for (const p of found) {
    const lower = p.toLowerCase();
    if (!IS_WIN || lower.endsWith(".exe")) return { cmd: p, prefix: [], path: p };
    if (lower.endsWith(".cmd") || lower.endsWith(".bat")) {
      const text = fs.readFileSync(p, "utf8");
      const m = text.match(/"%(?:~?dp0%?)\\?([^"]+?\.(?:c?js|mjs))"/i);
      if (m) {
        const js = path.resolve(path.dirname(p), m[1].replace(/\\/g, path.sep));
        const node = (await which("node"))[0];
        if (node && fs.existsSync(js)) return { cmd: node, prefix: [js], path: p };
        // No Node.js on PATH (unusual after an npm install, but possible): the desktop app's runtime can run the script itself.
        if (!node && process.versions.electron && fs.existsSync(js)) return { cmd: process.execPath, prefix: [js], path: p, env: { ELECTRON_RUN_AS_NODE: "1" } };
      }
      const exe = text.match(/"%(?:~?dp0%?)\\?([^"]+?\.exe)"/i);
      if (exe) {
        const e = path.resolve(path.dirname(p), exe[1]);
        if (fs.existsSync(e)) return { cmd: e, prefix: [], path: p };
      }
    }
  }
  return null;
}

export interface EngineStatus {
  id: EngineId;
  label: string;
  vendor: string;
  installed: boolean;
  version: string | null;
  signedIn: boolean;
  account: string | null;
  path: string | null;
  message: string;
  models: { id: string; label: string }[];
  npmAvailable: boolean;
  signInHelp: string;
}

const cache = new Map<EngineId, { at: number; status: EngineStatus }>();
/** Last known sign-in state, readable without waiting (the agent runner needs it synchronously). */
export const engineReady = new Map<EngineId, boolean>();
export async function refreshEngines() {
  for (const id of Object.keys(ENGINES) as EngineId[]) {
    try {
      await engineStatus(id, true);
    } catch {}
  }
}

export async function engineStatus(id: EngineId, fresh = false): Promise<EngineStatus> {
  const c = cache.get(id);
  if (!fresh && c && Date.now() - c.at < 15000) return c.status;
  const e = ENGINES[id];
  const base: EngineStatus = { id, label: e.label, vendor: e.vendor, installed: false, version: null, signedIn: false, account: null, path: null, message: "", models: e.models, npmAvailable: (await which("npm")).length > 0, signInHelp: e.signInHelp };
  const r = await resolveCli(e.bin);
  if (!r) {
    const s = { ...base, message: `${e.label} isn't installed on this computer yet.` };
    cache.set(id, { at: Date.now(), status: s });
    engineReady.set(id, false);
    return s;
  }
  const v = await run(r.cmd, [...r.prefix, "--version"], { timeoutMs: 20000, env: r.env });
  const version = (v.stdout || v.stderr).trim().split(/\r?\n/)[0]?.slice(0, 80) || null;
  let signedIn = false, account: string | null = null;
  if (id === "claude-code") {
    const a = await run(r.cmd, [...r.prefix, "auth", "status"], { timeoutMs: 20000, env: r.env });
    signedIn = a.code === 0;
    try {
      const j = JSON.parse(a.stdout);
      account = j.email || j.account?.email || j.organization?.name || null;
      if (typeof j.loggedIn === "boolean") signedIn = j.loggedIn;
    } catch {}
  } else {
    const a = await run(r.cmd, [...r.prefix, "login", "status"], { timeoutMs: 20000, env: r.env });
    signedIn = a.code === 0;
    account = (a.stdout || a.stderr).trim().split(/\r?\n/)[0]?.slice(0, 80) || null;
  }
  const s: EngineStatus = { ...base, installed: true, version, signedIn, account, path: r.path, message: signedIn ? `Signed in${account ? ` (${account})` : ""}.` : `Installed, not signed in yet.` };
  cache.set(id, { at: Date.now(), status: s });
  engineReady.set(id, s.installed && s.signedIn);
  return s;
}

/** Opens a visible terminal so the person can complete the CLI's own sign-in (or install) themselves. */
export async function openTerminal(id: EngineId, action: "login" | "install"): Promise<{ ok: boolean; message: string }> {
  const e = ENGINES[id];
  let line: string;
  if (action === "install") {
    if (!(await which("npm")).length) return { ok: false, message: "npm isn't installed. Install Node.js LTS from nodejs.org first, then try again." };
    line = `npm install -g ${e.npmPackage}`;
  } else {
    const r = await resolveCli(e.bin);
    if (!r) return { ok: false, message: `${e.label} isn't installed yet.` };
    line = id === "claude-code" ? `${e.bin} auth login` : `${e.bin} login`;
  }
  cache.delete(id);
  const title = action === "install" ? `Install ${e.label}` : `Sign in to ${e.label}`;
  try {
    if (IS_WIN) {
      // A fixed command line built from our own constants only; nothing from the user goes into it.
      spawn("cmd.exe", ["/d", "/c", "start", `"${title}"`, "cmd.exe", "/k", `"${line} && echo. && echo Done. You can close this window and go back to Bureau."`], { detached: true, stdio: "ignore", windowsHide: false, windowsVerbatimArguments: true }).unref();
    } else if (process.platform === "darwin") {
      spawn("osascript", ["-e", `tell application "Terminal" to do script "${line}"`, "-e", 'tell application "Terminal" to activate'], { detached: true, stdio: "ignore" }).unref();
    } else {
      const term = (await which("x-terminal-emulator"))[0] || (await which("gnome-terminal"))[0] || (await which("konsole"))[0] || (await which("xterm"))[0];
      if (!term) return { ok: false, message: `Open a terminal and run: ${line}` };
      spawn(term, term.includes("gnome-terminal") ? ["--", "bash", "-lc", `${line}; exec bash`] : ["-e", `bash -lc '${line}; exec bash'`], { detached: true, stdio: "ignore" }).unref();
    }
    return { ok: true, message: action === "install" ? `Installing ${e.label} in a new window. Come back when it says it's done.` : `A window opened for ${e.label}'s own sign-in. Finish it there, then come back.` };
  } catch (err: any) {
    return { ok: false, message: `Couldn't open a terminal (${err?.message ?? err}). Open one and run: ${line}` };
  }
}

// ---------------------------------------------------------------- turn-by-turn completion through a CLI

const TURN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["action", "reply", "tool_name", "tool_input_json"],
  properties: {
    action: { type: "string", enum: ["reply", "tool"], description: "reply = final answer for this turn; tool = call one tool" },
    reply: { type: "string", description: "Your message when action is reply, else empty" },
    tool_name: { type: "string", description: "Exact tool name when action is tool, else empty" },
    tool_input_json: { type: "string", description: "Tool input as a JSON object string when action is tool, else {}" },
  },
};

function toolCatalog(tools: ToolDef[]) {
  if (!tools.length) return "You have no tools for this turn: answer with action \"reply\".";
  return tools.map((t) => `### ${t.name}\n${t.description}\nInput JSON schema: ${JSON.stringify(t.input_schema)}`).join("\n\n");
}

function renderTranscript(messages: CompletionRequest["messages"]) {
  const out: string[] = [];
  for (const m of messages) {
    for (const b of m.content) {
      if (b.type === "text" && b.text) out.push(`${m.role === "user" ? "USER" : "YOU"}: ${b.text}`);
      else if (b.type === "tool_use") out.push(`YOU called tool ${b.name} with ${JSON.stringify(b.input)}`);
      else if (b.type === "tool_result") {
        const c = typeof b.content === "string" ? b.content : JSON.stringify(b.content);
        out.push(`TOOL RESULT${b.is_error ? " (error)" : ""}: ${c.length > 12000 ? c.slice(0, 12000) + "…[cut]" : c}`);
      }
    }
  }
  return out.join("\n\n");
}

function turnInstructions(tools: ToolDef[]) {
  return `\n\n## How you answer (this app's protocol)
You are running inside Bureau, a business operating system. Each turn you either reply or call exactly one of Bureau's tools listed below. Bureau runs the tool and shows you the result next turn. Your own built-in tools are switched off on purpose: use only these.
Answer with JSON only, matching the schema: {"action":"reply"|"tool","reply":"...","tool_name":"...","tool_input_json":"{...}"}.

## Bureau's tools
${toolCatalog(tools)}`;
}

let workDir: string | null = null;
function scratch() {
  workDir ??= fs.mkdtempSync(path.join(os.tmpdir(), "bureau-engine-"));
  return workDir;
}

function parseTurn(raw: string): { action: string; reply: string; tool_name: string; tool_input_json: string } | null {
  const t = raw.trim();
  const tryParse = (s: string) => {
    try {
      const j = JSON.parse(s);
      return j && typeof j === "object" && typeof j.action === "string" ? j : null;
    } catch {
      return null;
    }
  };
  return tryParse(t) ?? tryParse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
}

function toResult(turn: ReturnType<typeof parseTurn>, fallbackText: string, model: string, usage: CompletionResult["usage"], tools: ToolDef[]): CompletionResult {
  if (turn?.action === "tool" && turn.tool_name && tools.some((t) => t.name === turn.tool_name)) {
    let input: any = {};
    try {
      input = JSON.parse(turn.tool_input_json || "{}");
    } catch {}
    const content: Block[] = [{ type: "tool_use", id: `tu_${Math.random().toString(36).slice(2, 12)}`, name: turn.tool_name, input }];
    return { content, stopReason: "tool_use", usage, model };
  }
  const text = (turn?.reply || fallbackText || "").trim() || "(no answer)";
  return { content: [{ type: "text", text }], stopReason: "end_turn", usage, model };
}

export async function cliComplete(req: CompletionRequest): Promise<CompletionResult> {
  const engine = req.provider as EngineId;
  const e = ENGINES[engine];
  const r = await resolveCli(e.bin);
  if (!r) throw new ProviderError(`${e.label} isn't installed on this computer. Connect it in Settings → AI engines.`, false);
  const dir = scratch();
  const system = req.system + turnInstructions(req.tools);
  const prompt = `${renderTranscript(req.messages)}\n\nNow give your next turn as JSON.`;
  const stamp = Math.random().toString(36).slice(2, 10);
  if (engine === "claude-code") {
    const sysFile = path.join(dir, `system-${stamp}.md`);
    fs.writeFileSync(sysFile, system);
    const args = [...r.prefix, "-p", "--output-format", "json", "--system-prompt-file", sysFile, "--tools", "", "--strict-mcp-config", "--permission-mode", "dontAsk", "--no-session-persistence", "--json-schema", JSON.stringify(TURN_SCHEMA)];
    if (req.model && req.model !== "default") args.push("--model", req.model);
    if (req.effort) args.push("--effort", req.effort);
    const out = await run(r.cmd, args, { input: prompt, cwd: dir, timeoutMs: 15 * 60000, env: r.env });
    fs.rmSync(sysFile, { force: true });
    let j: any = null;
    try {
      j = JSON.parse(out.stdout);
    } catch {}
    if (!j) throw new ProviderError(`Claude Code didn't answer (${(out.stderr || out.stdout).trim().slice(0, 300) || `exit ${out.code}`}).`, out.code !== 1);
    if (j.is_error) {
      const msg = String(j.result ?? "").slice(0, 300);
      const signin = /log ?in|auth|credential|sign/i.test(msg);
      throw new ProviderError(signin ? "Claude Code isn't signed in. Open Settings → AI engines and sign in." : `Claude Code: ${msg}`, !signin);
    }
    const usage = { input: j.usage?.input_tokens ?? 0, output: j.usage?.output_tokens ?? 0, cacheRead: j.usage?.cache_read_input_tokens ?? 0 };
    const turn = j.structured_output && typeof j.structured_output === "object" ? j.structured_output : parseTurn(String(j.result ?? ""));
    return toResult(turn, String(j.result ?? ""), `claude-code:${req.model || "default"}`, usage, req.tools);
  }
  // Codex: no system-prompt flag, so the instructions lead the prompt.
  const schemaFile = path.join(dir, `schema-${stamp}.json`);
  const lastFile = path.join(dir, `last-${stamp}.txt`);
  fs.writeFileSync(schemaFile, JSON.stringify(TURN_SCHEMA));
  const args = [...r.prefix, "exec", "--json", "--skip-git-repo-check", "--sandbox", "read-only", "--output-schema", schemaFile, "--output-last-message", lastFile];
  if (req.model && req.model !== "default") args.push("--model", req.model);
  args.push("-");
  const out = await run(r.cmd, args, { input: `${system}\n\n---\n\n${prompt}`, cwd: dir, timeoutMs: 15 * 60000, env: r.env });
  const last = fs.existsSync(lastFile) ? fs.readFileSync(lastFile, "utf8") : "";
  fs.rmSync(schemaFile, { force: true });
  fs.rmSync(lastFile, { force: true });
  let usage = { input: 0, output: 0, cacheRead: 0 };
  for (const line of out.stdout.split(/\r?\n/)) {
    try {
      const ev = JSON.parse(line);
      const u = ev.usage ?? ev.turn?.usage;
      if (u) usage = { input: u.input_tokens ?? usage.input, output: u.output_tokens ?? usage.output, cacheRead: u.cached_input_tokens ?? usage.cacheRead };
    } catch {}
  }
  if (!last.trim()) {
    const err = (out.stderr || out.stdout).trim().slice(-400);
    const signin = /log ?in|auth|credential|sign/i.test(err);
    throw new ProviderError(signin ? "Codex isn't signed in. Open Settings → AI engines and sign in." : `Codex didn't answer (${err || `exit ${out.code}`}).`, !signin);
  }
  return toResult(parseTurn(last), last, `codex:${req.model || "default"}`, usage, req.tools);
}

/** One-off question with no tools, e.g. writing the company brief. Returns the reply text. */
export async function cliAsk(engine: EngineId, system: string, prompt: string, model = "default"): Promise<string> {
  const res = await cliComplete({ provider: engine as any, model, effort: "medium", apiKey: "", system, messages: [{ role: "user", content: [{ type: "text", text: prompt }] }], tools: [] });
  return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

export const engineWorkDir = () => config.local.workDir;
