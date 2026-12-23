import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { I } from "./icons";
import { useBoot } from "../lib/store";
import { api, onLive } from "../lib/api";
import { AutoTextarea, Button, useToast } from "./ui";

const NAV: { to: string; label: string; icon: keyof typeof I; count?: (o: any) => number; quiet?: boolean; group: string }[] = [
  { to: "/app/questions", label: "Decisions", icon: "question", count: (o) => o?.team?.open_questions ?? 0, group: "main" },
  { to: "/app/work", label: "Queue & work", icon: "work", count: (o) => o?.team?.work_in_progress ?? 0, quiet: true, group: "main" },
  { to: "/app/team", label: "Team", icon: "team", group: "main" },
  { to: "/app/skills", label: "Skills & routines", icon: "spark", group: "main" },
  { to: "/app/company", label: "Company, ICPs & rules", icon: "shield", group: "main" },
  { to: "/app/reports", label: "Reports", icon: "report", group: "business" },
  { to: "/app/inbox", label: "Inbox", icon: "inbox", count: (o) => o?.inbox?.new_messages ?? 0, quiet: true, group: "business" },
  { to: "/app/clients", label: "Clients & deals", icon: "clients", group: "business" },
  { to: "/app/money", label: "Money", icon: "money", group: "business" },
  { to: "/app/content", label: "Content", icon: "content", group: "business" },
  { to: "/app/knowledge", label: "Knowledge", icon: "book", group: "business" },
  { to: "/app/tasks", label: "Tasks", icon: "tasks", group: "business" },
  { to: "/app/usage", label: "Usage & budget", icon: "gauge", group: "system" },
  { to: "/app/settings", label: "Settings", icon: "settings", group: "system" },
];

export function Shell({ children }: { children: ReactNode }) {
  const { boot, theme, setTheme } = useBoot();
  const [open, setOpen] = useState(false);
  const [command, setCommand] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        nav("/app");
      }
    };
    window.addEventListener("scroll", onScroll);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  const o = boot?.overview;
  const brand = boot?.workspace?.brand ?? {};
  const appName = brand.app_name || boot?.workspace?.name || boot?.app.name || "Bureau";
  const groups: [string, string][] = [["main", "Agent"], ["business", "Your business"], ["system", ""]];
  const local = !!boot?.app.local;

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <WorkspaceSwitch appName={appName} />
        <button className="btn new-chat" onClick={() => nav("/app")}>
          <I.plus /> New chat <span className="spacer" /> <span className="kbd">Ctrl K</span>
        </button>
        <RecentChats />
        {groups.map(([g, label]) => (
          <nav className="nav" key={g}>
            {label && <div className="nav-label">{label}</div>}
            {NAV.filter((n) => n.group === g).map((n) => {
              const Icon = I[n.icon];
              const c = n.count?.(o) ?? 0;
              return (
                <NavLink key={n.to} to={n.to} end={n.to === "/app"} className={({ isActive }) => (isActive ? "active" : "")}>
                  <Icon />
                  <span>{n.label}</span>
                  {c > 0 && <span className={`count ${n.quiet ? "quiet" : ""}`}>{c}</span>}
                </NavLink>
              );
            })}
          </nav>
        ))}
        {boot?.user.is_superadmin && (
          <nav className="nav">
            <NavLink to="/app/admin" className={({ isActive }) => (isActive ? "active" : "")}>
              <I.shield /> <span>Admin</span>
            </NavLink>
          </nav>
        )}
        <div className="sidebar-foot row">
          <div className="grow small">
            <div style={{ fontWeight: 600 }} className="ellipsis">
              {boot?.user.name}
            </div>
            <div className="faint ellipsis tiny">{boot?.user.email}</div>
          </div>
          <Button variant="ghost" icon size="sm" aria-label="Switch theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? <I.sun /> : <I.moon />}
          </Button>
          {!local && (
            <Button variant="ghost" icon size="sm" aria-label="Sign out" onClick={async () => { await api.post("/auth/logout"); location.href = "/login"; }}>
              <I.logout />
            </Button>
          )}
        </div>
      </aside>
      <div className="main">
        <header className={`topbar ${scrolled ? "scrolled" : ""}`}>
          <Button variant="ghost" icon className="show-mobile" aria-label="Menu" onClick={() => setOpen((v) => !v)}>
            <I.menu />
          </Button>
          <div className="show-mobile row gap-6" style={{ fontWeight: 650 }}>
            <span className="monogram" style={{ width: 26, height: 26, fontSize: 14, borderRadius: 8 }}>{brand.monogram || appName.slice(0, 1)}</span>
            {appName}
          </div>
          <div className="spacer" />
          {boot?.workspace?.locked && (
            <Button size="sm" variant="accent" onClick={() => nav("/app/settings/billing")}>
              Choose a plan
            </Button>
          )}
          <EnginePill />
          <Button variant="primary" className="show-mobile" icon aria-label="New chat" onClick={() => nav("/app")}>
            <I.plus />
          </Button>
        </header>
        {children}
        <StatusBar />
      </div>
      <nav className="mobile-nav">
        {[{ to: "/app", label: "Chat", icon: "home" as const, quiet: false, group: "main" }, NAV[0], NAV[1], NAV[2], NAV[4]].map((n: any) => {
          const Icon = I[n.icon as keyof typeof I];
          const c = n.count?.(o) ?? 0;
          return (
            <NavLink key={n.to} to={n.to} end={n.to === "/app"} className={({ isActive }) => (isActive ? "active" : "")}>
              <Icon />
              {n.label.split(" ")[0]}
              {c > 0 && !n.quiet && <span className="dot" />}
            </NavLink>
          );
        })}
      </nav>
      {command && <CommandBar onClose={() => setCommand(false)} />}
    </div>
  );
}

function WorkspaceSwitch({ appName }: { appName: string }) {
  const { boot } = useBoot();
  const [open, setOpen] = useState(false);
  const brand = boot?.workspace?.brand ?? {};
  return (
    <div style={{ position: "relative" }}>
      <button className="ws-switch" onClick={() => setOpen((v) => !v)}>
        <span className="monogram">{brand.monogram || appName.slice(0, 1)}</span>
        <span className="grow" style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 650 }} className="ellipsis">{appName}</div>
          <div className="tiny faint ellipsis">{boot?.workspace?.name}</div>
        </span>
      </button>
      {open && (
        <div className="card" style={{ position: "absolute", top: 54, left: 0, right: 0, zIndex: 30, padding: 6 }}>
          {boot?.memberships.map((m) => (
            <button key={m.workspace_id} className="btn ghost" style={{ width: "100%", justifyContent: "flex-start" }} onClick={async () => { await api.post("/api/app/workspaces/switch", { id: m.workspace_id }); location.href = "/app"; }}>
              {m.brand?.app_name || m.name} {m.workspace_id === boot.workspace?.id && <I.check />}
            </button>
          ))}
          <button className="btn ghost" style={{ width: "100%", justifyContent: "flex-start" }} onClick={async () => {
            const name = prompt("Name of the new business");
            if (!name) return;
            await api.post("/api/app/workspaces", { name });
            location.href = "/app/onboarding";
          }}>
            <I.plus /> Add another business
          </button>
        </div>
      )}
    </div>
  );
}

function CommandBar({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const toast = useToast();
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const r = await api.post<{ conversationId: string }>("/api/app/chat", { text });
      onClose();
      nav(`/app?c=${r.conversationId}`);
    } catch (e: any) {
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="command" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="command-box">
        <AutoTextarea autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Tell your CEO what you want done…" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } if (e.key === "Escape") onClose(); }} />
        <div className="command-foot">
          <span className="small muted">Your CEO plans it and hands it to the right manager.</span>
          <span className="spacer" />
          <Button variant="primary" size="sm" disabled={busy || !text.trim()} onClick={send}>
            Send <I.send />
          </Button>
        </div>
      </div>
    </div>
  );
}

function RecentChats() {
  const [list, setList] = useState<any[]>([]);
  const loc = useLocation();
  const current = new URLSearchParams(loc.search).get("c");
  useEffect(() => {
    const load = () => api.get<any[]>("/api/app/conversations").then(setList).catch(() => {});
    void load();
    const off = onLive((type) => type === "message.created" && load());
    return off;
  }, [loc.search]);
  if (!list.length) return null;
  return (
    <nav className="nav chats">
      <div className="nav-label">Chats</div>
      {list.slice(0, 8).map((c) => (
        <NavLink key={c.id} to={`/app?c=${c.id}`} className={() => (loc.pathname === "/app" && current === c.id ? "active" : "")} title={c.title || c.last_message || "Chat"}>
          <span className="chat-dot" />
          <span className="ellipsis">{(c.title && c.title !== "Chat" ? c.title : c.last_message || "New chat").replace(/\s+/g, " ").slice(0, 60)}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function engineLabel(boot: any): { on: boolean; label: string } {
  const ready = boot?.app.engines_ready ?? {};
  if (ready["claude-code"] && ready.codex) return { on: true, label: "Claude Code + Codex" };
  if (ready["claude-code"]) return { on: true, label: "Claude Code" };
  if (ready.codex) return { on: true, label: "Codex" };
  if (boot?.keys?.length) return { on: true, label: boot.keys.map((k: any) => (k.provider === "anthropic" ? "Claude API" : "OpenAI API")).join(" + ") };
  if (boot?.app.platform_keys?.anthropic || boot?.app.platform_keys?.openai) return { on: true, label: "Hosted AI" };
  return { on: false, label: "No AI connected" };
}

function EnginePill() {
  const { boot } = useBoot();
  const nav = useNavigate();
  const e = engineLabel(boot);
  return (
    <button className={`engine-pill ${e.on ? "on" : "off"}`} onClick={() => nav("/app/settings/ai")} title="AI engines">
      <span className="dot" /> {e.label}
    </button>
  );
}

function StatusBar() {
  const { boot } = useBoot();
  const o = boot?.overview;
  const e = engineLabel(boot);
  return (
    <footer className="statusbar mono hide-mobile">
      <span className={e.on ? "ok" : "off"}>● {e.label}</span>
      <span>{o?.team?.work_in_progress ?? 0} running</span>
      <span>{o?.team?.open_questions ?? 0} waiting on you</span>
      {boot?.app.local && boot.app.work_dir && <span className="ellipsis" title={boot.app.work_dir}>folder {boot.app.work_dir}</span>}
      <span className="spacer" />
      <span>{boot?.app.local ? "local · no account" : "hosted"}</span>
    </footer>
  );
}
