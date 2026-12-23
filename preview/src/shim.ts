// Preview-only data layer: answers the app's API calls from recorded demo data, in memory.
// The desktop app opens straight into the chat, so the preview does too.
(window as any).__previewStart = (window as any).__previewStart ?? "/app";
import fixtures from "../fixtures.json";

const fx: Record<string, any> = JSON.parse(JSON.stringify(fixtures));
const now = () => new Date().toISOString();
const rid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 12)}`;

function splitUrl(u: string) {
  const url = new URL(u, "https://preview.local");
  return { path: url.pathname, params: url.searchParams };
}
// Look up a GET: exact key, else the same path with the filter params removed and the list filtered here.
function lookup(u: string): any {
  if (u in fx) return fx[u];
  const { path, params } = splitUrl(u);
  const filters: Record<string, string> = {};
  for (const k of ["status", "q", "kind", "query", "stage"]) {
    const v = params.get(k);
    if (v) filters[k] = v;
  }
  const candidates = Object.keys(fx).filter((k) => !k.startsWith("POST ") && splitUrl(k).path === path);
  // prefer a recorded key whose params are a subset of the request's
  const base =
    candidates.find((k) => [...splitUrl(k).params].every(([a, b]) => params.get(a) === b)) ??
    candidates.find((k) => params.get("kind") ? splitUrl(k).params.get("kind") === params.get("kind") : true);
  if (!base) return /\/(api\/v1|api\/app)\/[a-z-]+$/.test(path) ? [] : {};
  let data = fx[base];
  if (Array.isArray(data)) {
    const bp = splitUrl(base).params;
    data = data.filter((row) => {
      for (const [k, v] of Object.entries(filters)) {
        if (bp.get(k) === v) continue;
        if (k === "q" || k === "query") {
          if (!JSON.stringify(row).toLowerCase().includes(v.toLowerCase())) return false;
        } else if (k in row && !v.split(",").includes(String(row[k]))) return false;
      }
      return true;
    });
  }
  return data;
}

function collectionKeys(coll: string) {
  return Object.keys(fx).filter((k) => splitUrl(k).path === `/api/v1/${coll}` && Array.isArray(fx[k]));
}
function forEachRecord(id: string, fn: (row: any) => void) {
  for (const v of Object.values(fx)) {
    if (Array.isArray(v)) v.forEach((r) => r && r.id === id && fn(r));
    else if (v && v.id === id) fn(v);
  }
}

function answer(method: string, u: string, body: any): any {
  const { path } = splitUrl(u);
  if (method === "GET") return lookup(u);
  if (path === "/auth/login" || path === "/auth/signup") return { ok: true, user: fx["/auth/me"]?.user };
  if (path === "/api/app/onboarding/design") return fx["POST /api/app/onboarding/design"];
  if (path === "/api/app/company/brief") return fx["POST /api/app/company/brief"];
  const eng = path.match(/^\/api\/app\/engines\/([a-z-]+)\/(login|install|test|refresh)$/);
  if (eng) {
    const label = eng[1] === "codex" ? "Codex" : "Claude Code";
    if (eng[2] === "test") return { ok: true, reply: "Hello from Bureau" };
    if (eng[2] === "refresh") return { ok: true };
    showNote(eng[2] === "login" ? `In the desktop app this opens a window where you sign in to ${label} with your own account.` : `In the desktop app this opens a window that installs ${label}.`);
    return { ok: false, message: "Design preview: nothing was opened." };
  }
  if (path === "/api/app/chat") {
    const keys = Object.keys(fx).filter((k) => k.includes("/conversations/"));
    const key = keys.find((k) => k.includes(body?.conversation_id ?? "\u0000")) ?? keys[0];
    const conv = fx[key];
    const base = conv.messages[0];
    const text = String(body?.text ?? "");
    if (text.startsWith("/")) {
      conv.messages.push(
        { ...base, id: rid("m"), role: "user", content: text, meta: { command: true }, created_at: now() },
        { ...base, id: rid("m"), role: "assistant", author_id: null, author_name: null, meta: { system: true, kind: "command_output" }, content: `This is a design preview, so \`${text.split(/\s/)[0]}\` doesn't run here. In the desktop app it runs straight away and the result appears in this chat.`, created_at: now() },
      );
      return { conversationId: conv.conversation.id };
    }
    conv.messages.push(
      { ...base, id: rid("m"), role: "user", content: text, meta: {}, created_at: now() },
      { ...base, id: rid("m"), role: "assistant", author_id: null, author_name: null, meta: {}, content: "This is a design preview with demo data, so the team isn't connected to an AI here. In the desktop app, your CEO plans this through Claude Code or Codex, hands it to the right manager and reports back in this chat.", created_at: now() },
    );
    return { conversationId: conv.conversation.id, jobId: rid("job") };
  }
  const m = path.match(/^\/api\/v1\/([a-z-]+)(?:\/([^/]+))?(?:\/([a-z_-]+))?$/);
  if (m) {
    const [, coll, id, action] = m;
    if (method === "POST" && !id) {
      const row = { id: rid(coll.slice(0, 3)), ...body, created_at: now(), updated_at: now() };
      for (const k of collectionKeys(coll)) fx[k].unshift(row);
      return row;
    }
    if (id && method === "PATCH") {
      let out: any = { id, ...body };
      forEachRecord(id, (r) => (out = Object.assign(r, body, { updated_at: now() })));
      return out;
    }
    if (id && method === "DELETE") {
      for (const k of collectionKeys(coll)) fx[k] = fx[k].filter((r: any) => r.id !== id);
      return { ok: true };
    }
    if (id && action) {
      if (coll === "questions" && action === "answer") forEachRecord(id, (r) => Object.assign(r, { status: "answered", answered_at: now() }));
      if (coll === "invoices" && action === "send") forEachRecord(id, (r) => Object.assign(r, { status: r.status === "draft" ? "sent" : r.status, sent_at: now() }));
      return { ok: true, preview: true };
    }
  }
  if (path === "/api/billing/checkout" || path === "/api/billing/portal") return { url: "/app/settings/billing" };
  if (path === "/auth/logout") return { ok: true };
  return { ok: true, preview: true, ...(body && typeof body === "object" ? body : {}) };
}

const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const u = typeof input === "string" ? input : input instanceof URL ? input.pathname + input.search : input.url;
  if (!/^\/(api|auth)\//.test(u)) return realFetch(input as any, init);
  const method = (init?.method ?? "GET").toUpperCase();
  let body: any = undefined;
  try {
    body = init?.body ? JSON.parse(String(init.body)) : undefined;
  } catch {}
  await new Promise((r) => setTimeout(r, method === "GET" ? 120 : 260));
  const data = answer(method, u, body);
  return new Response(JSON.stringify(data ?? null), { status: 200, headers: { "content-type": "application/json" } });
};

// No live server: a quiet stand-in for the event stream.
class QuietEventSource {
  onopen: any = null;
  onerror: any = null;
  constructor(_u: string) {}
  addEventListener() {}
  close() {}
}
(window as any).EventSource = QuietEventSource;

// Storage can be refused inside a sandboxed frame.
try {
  window.localStorage.getItem("x");
} catch {
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
  Object.defineProperty(window, "localStorage", { value: store, configurable: true });
}

// Links to server-only pages (API spec, agent guide) stay put in the preview.
document.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement)?.closest?.("a");
  const href = a?.getAttribute("href") ?? "";
  if (href.startsWith("/auth/oidc/")) {
    e.preventDefault();
    showNote("In the live app this opens the provider's sign-in. The preview signs you in as the demo owner.");
    (window as any).__previewNav?.("/app");
  } else if (href === "/llms.txt" || href === "/openapi.json" || href.startsWith("/auth/") || href.startsWith("/api/")) {
    e.preventDefault();
    showNote("This link opens a page on the live server, so it does nothing in the preview.");
  }
}, true);

let noteTimer: any;
export function showNote(text: string) {
  let el = document.getElementById("pv-note");
  if (!el) {
    el = document.createElement("div");
    el.id = "pv-note";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add("on");
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => el!.classList.remove("on"), 3200);
}
(window as any).__previewNote = showNote;

// A small screen picker so every main screen is one tap away on a phone.
const SCREENS: [string, string][] = [
  ["First run: connect your AI", "/app/onboarding?step=1"], ["First run: company form", "/app/onboarding?step=2"], ["Chat (new)", "/app"], ["Chat with commands", "/app?c=__cmd"],
  ["Company, ICPs and rules", "/app/company"], ["AI engines", "/app/settings/ai"],
  ["AI team", "/app/team"], ["Work in progress", "/app/work"], ["Questions for you", "/app/questions"],
  ["Reports", "/app/reports"], ["Clients and pipeline", "/app/clients"], ["Invoices and quotes", "/app/money"],
  ["Inbox", "/app/inbox"], ["Content calendar", "/app/content"], ["Knowledge", "/app/knowledge"],
  ["Skills and routines", "/app/skills"], ["Usage and costs", "/app/usage"], ["Settings", "/app/settings/business"],
];
// the conversation driven by slash commands is the newest one
const convs = (fx["/api/app/conversations"] ?? []) as any[];
const cmdConv = convs.find((c) => /\/rule|\/run|\/tasks/.test(c.last_message ?? "") || /rule/i.test(c.title ?? "")) ?? convs[0];
for (const sc of SCREENS) if (sc[1] === "/app?c=__cmd") sc[1] = cmdConv ? `/app?c=${cmdConv.id}` : "/app";
function mountPicker() {
  const wrap = document.createElement("div");
  wrap.id = "pv-picker";
  wrap.innerHTML = `<button type="button" id="pv-toggle" aria-expanded="false" aria-controls="pv-menu">Preview screens</button><div id="pv-menu" hidden><p>Design preview with demo data. Nothing here is saved or sent.</p><nav></nav></div>`;
  const nav = wrap.querySelector("nav")!;
  for (const [label, to] of SCREENS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.onclick = () => {
      (window as any).__previewNav?.(to);
      menu.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      window.scrollTo(0, 0);
    };
    nav.appendChild(b);
  }
  const menu = wrap.querySelector("#pv-menu") as HTMLElement;
  const toggle = wrap.querySelector("#pv-toggle") as HTMLButtonElement;
  toggle.onclick = () => {
    menu.hidden = !menu.hidden;
    toggle.setAttribute("aria-expanded", String(!menu.hidden));
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !menu.hidden) { menu.hidden = true; toggle.setAttribute("aria-expanded", "false"); toggle.focus(); }
  });
  document.body.appendChild(wrap);
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountPicker);
else mountPicker();
