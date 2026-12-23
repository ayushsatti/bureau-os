import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { Badge, Button, CopyButton, Seg, useToast } from "./ui";
import { I } from "./icons";

export interface EngineStatus {
  id: "claude-code" | "codex";
  label: string;
  vendor: string;
  installed: boolean;
  version: string | null;
  signedIn: boolean;
  account: string | null;
  message: string;
  npmAvailable: boolean;
  signInHelp: string;
}
export interface EnginesInfo {
  local: boolean;
  preferred: string;
  engines: EngineStatus[];
  api_keys: string[];
  connected: boolean;
}

const MARK: Record<string, string> = { "claude-code": "#0A0A0A", codex: "#1F6E80" };
const INSTALL: Record<string, string> = { "claude-code": "npm install -g @anthropic-ai/claude-code", codex: "npm install -g @openai/codex" };
const LOGIN: Record<string, string> = { "claude-code": "claude auth login", codex: "codex login" };

export function useEngines(pollWhileWaiting = true) {
  const [info, setInfo] = useState<EnginesInfo | null>(null);
  const [waiting, setWaiting] = useState(false);
  const load = async (fresh = false) => {
    if (fresh) await Promise.all(["claude-code", "codex"].map((e) => api.post(`/api/app/engines/${e}/refresh`).catch(() => null)));
    const r = await api.get<EnginesInfo>("/api/app/engines");
    setInfo(r);
    return r;
  };
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (!waiting || !pollWhileWaiting) return;
    const t = setInterval(async () => {
      const r = await load(true);
      if (r.engines.every((e) => !e.installed || e.signedIn) && r.engines.some((e) => e.signedIn)) setWaiting(false);
    }, 4000);
    const stop = setTimeout(() => setWaiting(false), 5 * 60000);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [waiting]);
  return { info, load, setWaiting, waiting };
}

/** Claude Code and Codex, connected on this computer through each CLI's own sign-in. */
export function EngineCards({ compact = false, onChange }: { compact?: boolean; onChange?: (i: EnginesInfo) => void }) {
  const { info, load, setWaiting, waiting } = useEngines();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [tested, setTested] = useState<Record<string, string>>({});
  const first = useRef(true);
  useEffect(() => {
    if (info && onChange) onChange(info);
    first.current = false;
  }, [info]);

  if (!info) return <div className="card pad row"><span className="spinner" /> <span className="muted small">Looking for Claude Code and Codex on this computer…</span></div>;

  const act = async (id: string, action: "login" | "install" | "test") => {
    setBusy(`${id}:${action}`);
    try {
      const r = await api.post(`/api/app/engines/${id}/${action}`);
      if (action === "test") setTested({ ...tested, [id]: r.ok ? `Works: "${r.reply}"` : r.reply });
      else {
        toast(r.message, r.ok ? undefined : "bad");
        if (r.ok) setWaiting(true);
      }
    } catch (e: any) {
      toast(e.message, "bad");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="col gap-16">
      <div className={compact ? "col gap-6" : "grid grid-2"} style={{ gap: 12 }}>
        {info.engines.map((e) => (
          <div key={e.id} className="card pad col engine-card" style={{ gap: 12 }}>
            <div className="row">
              <span className="engine-mark" style={{ background: MARK[e.id] }}>{e.id === "codex" ? "CX" : "CC"}</span>
              <div className="grow">
                <b>{e.label}</b>
                <div className="tiny muted">by {e.vendor}{e.version ? ` · ${e.version}` : ""}</div>
              </div>
              {e.signedIn ? <Badge tone="good">Connected</Badge> : e.installed ? <Badge tone="warn">Not signed in</Badge> : <Badge>Not installed</Badge>}
            </div>
            <div className="small muted">{e.signedIn ? `Signed in${e.account ? ` as ${e.account}` : ""}. Your team can use your ${e.vendor} plan through it.` : e.installed ? e.signInHelp : `Install ${e.label} once on this computer, then sign in with your own account.`}</div>
            {info.local ? (
              <div className="row wrap gap-6">
                {!e.installed && (e.npmAvailable ? <Button size="sm" variant="primary" disabled={!!busy} onClick={() => act(e.id, "install")}>{busy === `${e.id}:install` ? "Opening…" : "Install"}</Button> : <span className="tiny muted">Install Node.js LTS from nodejs.org first, then run:</span>)}
                {e.installed && !e.signedIn && <Button size="sm" variant="primary" disabled={!!busy} onClick={() => act(e.id, "login")}>{busy === `${e.id}:login` ? "Opening…" : `Sign in to ${e.label}`}</Button>}
                {e.signedIn && <Button size="sm" disabled={!!busy} onClick={() => act(e.id, "test")}>{busy === `${e.id}:test` ? "Asking…" : "Test it"}</Button>}
                <Button size="sm" variant="ghost" onClick={() => load(true)}><I.refresh /> Check again</Button>
              </div>
            ) : (
              <div className="tiny muted">Engines run on the owner's computer. Open the Bureau desktop app to connect them.</div>
            )}
            {info.local && !e.signedIn && (
              <div className="term small">
                <span className="faint">$</span> {e.installed ? LOGIN[e.id] : INSTALL[e.id]}
                <span className="spacer" />
                <CopyButton text={e.installed ? LOGIN[e.id] : INSTALL[e.id]} />
              </div>
            )}
            {tested[e.id] && <div className="tiny" style={{ color: tested[e.id].startsWith("Works") ? "var(--good)" : "var(--bad)" }}>{tested[e.id]}</div>}
          </div>
        ))}
      </div>
      {waiting && <div className="small muted row"><span className="spinner" /> Waiting for you to finish in the other window. This updates on its own.</div>}
      {!compact && (info.engines.some((e) => e.signedIn) || info.api_keys.length > 0) && (
        <div className="row wrap">
          <span className="small muted">Which AI does the work</span>
          <Seg
            value={info.preferred}
            options={[{ value: "auto", label: "Automatic" }, ...info.engines.filter((e) => e.signedIn).map((e) => ({ value: e.id, label: e.label })), ...info.api_keys.map((k) => ({ value: k, label: k === "anthropic" ? "Claude API key" : "OpenAI API key" }))]}
            onChange={async (v) => {
              await api.patch("/api/app/engines/preferred", { engine: v });
              await load();
            }}
          />
        </div>
      )}
    </div>
  );
}
