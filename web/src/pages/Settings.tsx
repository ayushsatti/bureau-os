import { useEffect, useState } from "react";
import { NavLink, useParams, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useData } from "../lib/hooks";
import { useBoot, isAdmin } from "../lib/store";
import { ago, date } from "../lib/format";
import { Badge, Button, CopyButton, Field, Loading, Modal, PageHead, Toggle, useAction, useConfirm } from "../components/ui";
import { I } from "../components/icons";
import { EngineCards } from "../components/Engines";

const TABS = [
  ["business", "Business"],
  ["ai", "AI engines"],
  ["approvals", "Approvals"],
  ["email", "Email"],
  ["people", "People"],
  ["developers", "API & MCP"],
  ["billing", "Billing"],
  ["account", "Your account"],
] as const;

export default function Settings() {
  const { tab = "business" } = useParams();
  const { boot } = useBoot();
  const tabs = TABS.filter(([k]) => !(boot?.app.local && (k === "billing" || k === "people")));
  return (
    <div className="page narrow">
      <PageHead title={<>Settings</>} />
      <div className="tabs">
        {tabs.map(([k, l]) => <NavLink key={k} to={`/app/settings/${k}`} className={tab === k ? "active" : ""}>{l}</NavLink>)}
      </div>
      {tab === "business" && <BusinessTab />}
      {tab === "ai" && <AiTab />}
      {tab === "approvals" && <ApprovalsTab />}
      {tab === "email" && <EmailTab />}
      {tab === "people" && <PeopleTab />}
      {tab === "developers" && <DevelopersTab />}
      {tab === "billing" && <BillingTab />}
      {tab === "account" && <AccountTab />}
    </div>
  );
}

function BusinessTab() {
  const { boot, reload } = useBoot();
  const ws = boot?.workspace;
  const [f, setF] = useState<Record<string, any>>({ name: ws?.name ?? "", app_name: ws?.brand?.app_name ?? "", tagline: ws?.brand?.tagline ?? "", color: ws?.brand?.color ?? "#1e3a32", monogram: ws?.brand?.monogram ?? "", timezone: ws?.settings?.timezone ?? "UTC", currency: ws?.settings?.currency ?? "USD", ...ws?.profile });
  const { busy, run } = useAction();
  const admin = isAdmin(boot);
  const tz = (Intl as any).supportedValuesOf?.("timeZone") ?? ["UTC"];
  const save = () => run(async () => {
    await api.patch("/api/app/workspace", {
      name: f.name,
      brand: { app_name: f.app_name, tagline: f.tagline, color: f.color, monogram: f.monogram.slice(0, 2).toUpperCase() },
      settings: { timezone: f.timezone, currency: f.currency },
      profile: { business_name: f.name, what_you_sell: f.what_you_sell ?? "", customers: f.customers ?? "", website: f.website ?? "", voice: f.voice ?? "", location: f.location ?? "", goals: f.goals ?? "", week_eaters: f.week_eaters ?? "" },
    });
    await reload();
  }, "Saved");
  const up = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <fieldset disabled={!admin} style={{ border: 0, padding: 0, margin: 0 }} className="col gap-24">
      <div className="card pad col gap-16">
        <div className="section-title">Your own app</div>
        <div className="row gap-16">
          <span className="monogram xl" style={{ background: f.color }}>{f.monogram || f.app_name.slice(0, 1)}</span>
          <div className="grow grid grid-2">
            <Field label="App name"><input className="input" value={f.app_name} onChange={up("app_name")} /></Field>
            <Field label="Initials"><input className="input" maxLength={2} value={f.monogram} onChange={up("monogram")} /></Field>
            <Field label="Brand colour"><div className="row"><input type="color" value={f.color} onChange={up("color")} style={{ width: 44, height: 38, border: 0, background: "none" }} /><input className="input" value={f.color} onChange={up("color")} /></div></Field>
            <Field label="Tagline"><input className="input" value={f.tagline} onChange={up("tagline")} /></Field>
          </div>
        </div>
      </div>
      <div className="card pad col gap-16">
        <div className="section-title">About the business</div>
        <div className="small muted">Every agent reads this. The more specific, the better the work.</div>
        <div className="grid grid-2">
          <Field label="Business name"><input className="input" value={f.name} onChange={up("name")} /></Field>
          <Field label="Website"><input className="input" value={f.website ?? ""} onChange={up("website")} /></Field>
        </div>
        <Field label="What you sell"><textarea className="textarea" value={f.what_you_sell ?? ""} onChange={up("what_you_sell")} /></Field>
        <Field label="Who buys"><textarea className="textarea" value={f.customers ?? ""} onChange={up("customers")} /></Field>
        <Field label="How you sound" hint="e.g. Warm, direct, a little playful. Never salesy."><input className="input" value={f.voice ?? ""} onChange={up("voice")} /></Field>
        <Field label="Goals right now"><input className="input" value={f.goals ?? ""} onChange={up("goals")} /></Field>
        <div className="grid grid-3">
          <Field label="Location"><input className="input" value={f.location ?? ""} onChange={up("location")} /></Field>
          <Field label="Time zone"><select className="select" value={f.timezone} onChange={up("timezone")}>{tz.map((z: string) => <option key={z}>{z}</option>)}</select></Field>
          <Field label="Currency"><input className="input" maxLength={3} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase() })} /></Field>
        </div>
      </div>
      {admin && <div className="row"><span className="spacer" /><SampleData /><Button variant="primary" disabled={busy} onClick={save}>Save</Button></div>}
    </fieldset>
  );
}

function SampleData() {
  const { run, busy } = useAction();
  const { confirm, el } = useConfirm();
  return (
    <>
      {el}
      <Button disabled={busy} onClick={() => run(() => api.post("/api/app/sample-data"), "Sample records added. Everything is marked 'sample'.")}>Load sample data</Button>
      <Button variant="ghost" disabled={busy} onClick={async () => { if (await confirm("Remove all sample records?", true)) await run(() => api.del("/api/app/sample-data"), "Sample data removed"); }}>Remove sample data</Button>
    </>
  );
}

function AiTab() {
  const { boot, reload } = useBoot();
  const { busy, run } = useAction();
  const { confirm, el } = useConfirm();
  const [keys, setKeys] = useState({ anthropic: "", openai: "" });
  const [web, setWeb] = useState(!!boot?.workspace?.settings?.web_search);
  const has = (p: string) => boot?.keys.find((k) => k.provider === p);
  const admin = isAdmin(boot);
  const card = (p: "anthropic" | "openai", title: string, desc: string, url: string) => (
    <div className="card pad col gap-16">
      <div className="row">
        <div className="grow"><b>{title}</b><div className="small muted">{desc}</div></div>
        {has(p) ? <Badge tone="good">Connected · {has(p)!.hint}</Badge> : boot?.app.platform_keys[p] ? <Badge tone="info">Included in your plan</Badge> : <Badge>Not connected</Badge>}
      </div>
      {admin && (
        <div className="row">
          <input className="input grow" type="password" placeholder={has(p) ? "Paste a new key to replace it" : "Paste your API key"} value={keys[p]} onChange={(e) => setKeys({ ...keys, [p]: e.target.value })} autoComplete="off" />
          <Button variant="primary" disabled={busy || keys[p].length < 10} onClick={() => run(async () => { await api.put(`/api/app/keys/${p}`, { key: keys[p] }); setKeys({ ...keys, [p]: "" }); await reload(); }, "Key checked and saved")}>Save</Button>
          {has(p) && <Button variant="ghost" onClick={async () => { if (await confirm(`Remove the ${title} key?`, true)) await run(async () => { await api.del(`/api/app/keys/${p}`); await reload(); }); }}>Remove</Button>}
        </div>
      )}
      <div className="small muted">Get a key at <a href={url} target="_blank" rel="noreferrer">{url.replace("https://", "")}</a>. It's encrypted on the server and never shown again. Usage is billed by {p === "anthropic" ? "Anthropic" : "OpenAI"} to you.</div>
    </div>
  );
  return (
    <div className="col gap-16">
      {el}
      <div className="section-title">On this computer</div>
      <EngineCards onChange={() => void reload()} />
      <div className="section-title mt-16">Or an API key</div>
      <div className="callout small">{boot?.app.local ? "Optional. Claude Code or Codex above is enough. An API key is useful for web search, or if you'd rather pay per use." : "Your team runs on Claude, ChatGPT, or both. Add either key; each agent can use a different model (Team → click an agent)."}</div>
      {card("anthropic", "Claude (Anthropic)", "Claude Opus, Sonnet and Haiku.", "https://platform.claude.com/settings/keys")}
      {card("openai", "ChatGPT (OpenAI)", "GPT models through the OpenAI API.", "https://platform.openai.com/api-keys")}
      <div className="card pad row">
        <div className="grow"><b>Web search</b><div className="small muted">Let agents search the web (for research, competitors, news). Adds a small cost per search.</div></div>
        <Toggle on={web} label="Web search" onChange={(v) => admin && run(async () => { setWeb(v); await api.patch("/api/app/workspace", { settings: { web_search: v } }); await reload(); })} />
      </div>
    </div>
  );
}

function ApprovalsTab() {
  const { boot, reload } = useBoot();
  const { run } = useAction();
  const approvals = boot?.workspace?.settings?.approvals ?? {};
  return (
    <div className="col gap-16">
      <div className="callout small">Your team never sends, publishes or deletes behind your back. These actions become a decision card for you unless you switch them to automatic. Everything is logged either way.</div>
      <div className="card">
        {Object.entries(boot?.approval_categories ?? {}).map(([k, label]) => (
          <div key={k} className="list-row" style={{ cursor: "default" }}>
            <div className="grow"><div style={{ fontWeight: 550 }}>{label}</div><div className="tiny muted">{approvals[k] === "auto" ? "Your team does this without asking." : "You approve each one."}</div></div>
            <span className="small muted">{approvals[k] === "auto" ? "Automatic" : "Ask me"}</span>
            <Toggle on={approvals[k] === "auto"} label={label} onChange={(v) => isAdmin(boot) && run(async () => { await api.patch("/api/app/workspace", { settings: { approvals: { [k]: v ? "auto" : "ask" } } }); await reload(); }, "Saved")} />
          </div>
        ))}
      </div>
    </div>
  );
}

function EmailTab() {
  const { boot, reload } = useBoot();
  const s = boot?.workspace?.settings?.smtp ?? {};
  const [f, setF] = useState({ host: s.host ?? "", port: s.port ?? 587, secure: !!s.secure, user: s.user ?? "", pass: "", from: s.from ?? "" });
  const { busy, run } = useAction();
  return (
    <div className="col gap-16">
      <div className="callout small">Emails to your clients (replies, invoices, reminders) go out from your own address. Use your email provider's SMTP details: Google Workspace, Microsoft 365, Zoho, Hostinger Mail, Postmark, etc.</div>
      <div className="card pad col gap-16">
        <div className="row"><b className="grow">Status</b>{boot?.email_configured ? <Badge tone="good">Ready</Badge> : <Badge tone="warn">Not set up: emails are saved but not sent</Badge>}</div>
        <div className="grid grid-2">
          <Field label="SMTP server"><input className="input" value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} placeholder="smtp.hostinger.com" /></Field>
          <Field label="Port"><input className="input" type="number" value={f.port} onChange={(e) => setF({ ...f, port: Number(e.target.value) })} /></Field>
          <Field label="Username"><input className="input" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} /></Field>
          <Field label="Password" hint={s.has_password ? "Saved. Leave empty to keep it." : undefined}><input className="input" type="password" value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} autoComplete="new-password" /></Field>
        </div>
        <Field label="Send as" hint='e.g. "Maya at Bloom Studio <hello@bloomstudio.com>"'><input className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
        <div className="row"><Toggle on={f.secure} onChange={(v) => setF({ ...f, secure: v })} label="SSL" /> <span className="small">Use SSL (port 465)</span></div>
        <div className="row">
          <span className="spacer" />
          <Button disabled={busy || !boot?.email_configured} onClick={() => run(async () => { const r = await api.post("/api/app/email/test"); if (r.status !== "sent") throw new Error(r.error ?? "Not sent"); }, "Test email sent to you")}>Send a test</Button>
          <Button variant="primary" disabled={busy || !f.host || !f.from} onClick={() => run(async () => { await api.patch("/api/app/workspace", { settings: { smtp: { ...f, pass: f.pass || undefined } } }); await reload(); }, "Saved")}>Save</Button>
        </div>
      </div>
    </div>
  );
}

function PeopleTab() {
  const { boot } = useBoot();
  const m = useData<any>("/api/app/members");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [link, setLink] = useState<string | null>(null);
  const { busy, run } = useAction();
  const admin = isAdmin(boot);
  if (!m.data) return <Loading />;
  return (
    <div className="col gap-16">
      {admin && (
        <div className="card pad row wrap">
          <input className="input grow" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <select className="select" style={{ width: 140 }} value={role} onChange={(e) => setRole(e.target.value)}><option value="admin">Admin</option><option value="member">Member</option><option value="viewer">Viewer</option></select>
          <Button variant="primary" disabled={busy || !email} onClick={() => run(async () => { const r = await api.post("/api/app/invites", { email, role }); setLink(r.link); setEmail(""); m.reload(); }, "Invite created")}>Invite</Button>
        </div>
      )}
      {link && <div className="callout small row"><span className="grow ellipsis">Invite link: {link}</span><CopyButton text={link} /></div>}
      <div className="card">
        {m.data.members.map((u: any) => (
          <div key={u.id} className="list-row" style={{ cursor: "default" }}>
            <div className="grow"><b>{u.name}</b> <span className="small muted">{u.email}</span></div>
            {admin && u.id !== boot?.user.id ? (
              <select className="select" style={{ width: 130 }} value={u.role} onChange={(e) => run(async () => { await api.patch(`/api/app/members/${u.id}`, { role: e.target.value }); m.reload(); }, "Role changed")}>
                {["owner", "admin", "member", "viewer"].map((r) => <option key={r}>{r}</option>)}
              </select>
            ) : <Badge>{u.role}</Badge>}
            {admin && u.id !== boot?.user.id && u.role !== "owner" && <Button size="sm" variant="ghost" icon aria-label="Remove" onClick={() => run(async () => { await api.del(`/api/app/members/${u.id}`); m.reload(); })}><I.x /></Button>}
          </div>
        ))}
        {m.data.invites.map((i: any) => (
          <div key={i.id} className="list-row" style={{ cursor: "default" }}>
            <div className="grow"><span className="muted">{i.email}</span> <Badge tone="warn">Invited</Badge></div><Badge>{i.role}</Badge>
            {admin && <Button size="sm" variant="ghost" icon aria-label="Cancel invite" onClick={() => run(async () => { await api.del(`/api/app/invites/${i.id}`); m.reload(); })}><I.x /></Button>}
          </div>
        ))}
      </div>
      <div className="small muted">Owners and admins change settings. Members work with the team. Viewers can look but not change anything.</div>
    </div>
  );
}

function DevelopersTab() {
  const keys = useData<any[]>("/api/app/api-keys");
  const hooks = useData<any[]>("/api/app/webhooks");
  const [name, setName] = useState("");
  const [readOnly, setReadOnly] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [hookUrl, setHookUrl] = useState("");
  const [hookEvents, setHookEvents] = useState("*");
  const [secret, setSecret] = useState<string | null>(null);
  const { busy, run } = useAction();
  const mcpUrl = `${location.origin}/mcp`;
  return (
    <div className="col gap-24">
      <div className="card pad col gap-16">
        <div className="section-title">Connect any AI agent (MCP)</div>
        <div className="small muted">Claude, ChatGPT, Cursor or any MCP client can read and run your OS: every screen you see is also a tool. Create a key below, then add this server to your client with the key as a Bearer token.</div>
        <div className="row"><code className="mono grow">{mcpUrl}</code><CopyButton text={mcpUrl} /></div>
        <pre className="small mono" style={{ background: "var(--surface-2)", padding: 12, borderRadius: 10, whiteSpace: "pre-wrap", margin: 0 }}>{`{
  "mcpServers": {
    "my-os": {
      "type": "http",
      "url": "${mcpUrl}",
      "headers": { "Authorization": "Bearer bk_YOUR_KEY" }
    }
  }
}`}</pre>
        <div className="row small wrap gap-16"><a href="/openapi.json" target="_blank">OpenAPI spec</a><a href="/llms.txt" target="_blank">llms.txt (plain-language guide for agents)</a></div>
      </div>
      <div className="card pad col gap-16">
        <div className="section-title">API keys</div>
        <div className="row wrap">
          <input className="input grow" placeholder="What is this key for?" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="row"><Toggle on={readOnly} onChange={setReadOnly} label="Read only" /><span className="small">Read only</span></div>
          <Button variant="primary" disabled={busy || !name} onClick={() => run(async () => { const r = await api.post("/api/app/api-keys", { name, scopes: readOnly ? ["read"] : ["read", "write"] }); setCreated(r.key); setName(""); keys.reload(); })}>Create key</Button>
        </div>
        {(keys.data ?? []).map((k) => (
          <div key={k.id} className="row small" style={{ opacity: k.revoked_at ? 0.5 : 1 }}>
            <b className="grow">{k.name}</b><code className="mono">{k.prefix}…</code><Badge>{k.scopes}</Badge><span className="muted">{k.last_used_at ? `used ${ago(k.last_used_at)}` : "never used"}</span>
            {!k.revoked_at ? <Button size="sm" variant="ghost" onClick={() => run(async () => { await api.del(`/api/app/api-keys/${k.id}`); keys.reload(); }, "Key revoked")}>Revoke</Button> : <Badge tone="bad">Revoked</Badge>}
          </div>
        ))}
        <div className="tiny muted">Agents and API keys follow your approval settings: they can't send, publish or delete without your OK unless you've made that automatic.</div>
      </div>
      <div className="card pad col gap-16">
        <div className="section-title">Webhooks</div>
        <div className="small muted">Send events to Zapier, Make, n8n or your own code: contact.created, inbox.received, deal.won, invoice.paid, quote.accepted, content.scheduled, content.published, job.updated, question.created and more. Use * for everything or a list like <code>invoice.*,deal.won</code>.</div>
        <div className="row wrap">
          <input className="input grow" placeholder="https://hooks.zapier.com/…" value={hookUrl} onChange={(e) => setHookUrl(e.target.value)} />
          <input className="input" style={{ width: 200 }} value={hookEvents} onChange={(e) => setHookEvents(e.target.value)} />
          <Button variant="primary" disabled={busy || !hookUrl} onClick={() => run(async () => { const r = await api.post("/api/app/webhooks", { url: hookUrl, events: hookEvents }); setSecret(r.secret); setHookUrl(""); hooks.reload(); })}>Add</Button>
        </div>
        {(hooks.data ?? []).map((h) => (
          <div key={h.id} className="row small"><span className="grow ellipsis">{h.url}</span><Badge>{h.events}</Badge>{h.last_status != null && <Badge tone={h.last_status >= 200 && h.last_status < 300 ? "good" : "bad"}>{h.last_status || "failed"}</Badge>}<Button size="sm" variant="ghost" onClick={() => run(async () => { await api.del(`/api/app/webhooks/${h.id}`); hooks.reload(); })}>Remove</Button></div>
        ))}
      </div>
      <Modal open={!!created || !!secret} onClose={() => { setCreated(null); setSecret(null); }}>
        <h3 style={{ marginBottom: 8 }}>{created ? "Your new API key" : "Webhook signing secret"}</h3>
        <p className="small muted">Copy it now. It won't be shown again.</p>
        <div className="row"><code className="mono grow" style={{ wordBreak: "break-all" }}>{created ?? secret}</code><CopyButton text={(created ?? secret)!} /></div>
        <div className="row mt-16"><span className="spacer" /><Button variant="primary" onClick={() => { setCreated(null); setSecret(null); }}>Done</Button></div>
      </Modal>
    </div>
  );
}

function BillingTab() {
  const { boot } = useBoot();
  const plans = useData<any>("/api/billing/plans");
  const [params] = useSearchParams();
  const { busy, run } = useAction();
  const ws = boot?.workspace;
  if (!plans.data) return <Loading />;
  if (!plans.data.enabled)
    return <div className="card pad"><b>Self-hosted</b><div className="small muted mt-8">Billing is switched off on this server, so every feature is unlocked. To sell plans, set BILLING_ENABLED and your Stripe keys (see the deploy guide).</div></div>;
  return (
    <div className="col gap-16">
      {params.get("checkout") === "success" && <div className="banner info">Thanks! Your plan is active.</div>}
      <div className="card pad row">
        <div className="grow"><b>Current plan: {ws?.plan}</b><div className="small muted">Status: {ws?.subscription_status}{ws?.subscription_status === "trialing" && ws?.trial_ends_at ? ` · trial ends ${date(ws.trial_ends_at)}` : ""}</div></div>
        {boot?.role === "owner" && ws?.subscription_status !== "trialing" && <Button disabled={busy} onClick={() => run(async () => { const r = await api.post("/api/billing/portal"); location.href = r.url; })}>Manage billing</Button>}
      </div>
      <div className="grid grid-3">
        {plans.data.plans.map((p: any) => (
          <div key={p.id} className="card price-card">
            <b style={{ fontSize: 18 }}>{p.name}</b>
            <div className="small muted">{p.blurb}</div>
            <ul className="check-list small"><li>{p.seats} people</li><li>Up to {p.managers} managers</li><li>Unlimited workers and routines</li></ul>
            {boot?.role === "owner" && <Button variant="primary" disabled={busy || !p.available} onClick={() => run(async () => { const r = await api.post("/api/billing/checkout", { plan: p.id }); location.href = r.url; })}>{p.available ? `Choose ${p.name}` : "Not available"}</Button>}
          </div>
        ))}
      </div>
    </div>
  );
}

function AccountTab() {
  const { boot } = useBoot();
  const me = useData<any>("/auth/me");
  const [params] = useSearchParams();
  const [pw, setPw] = useState({ current: "", password: "" });
  const { busy, run } = useAction();
  const [push, setPush] = useState<string>(typeof Notification !== "undefined" ? Notification.permission : "unsupported");
  useEffect(() => {
    if (params.get("linked")) void me.reload();
  }, [params]);
  const enablePush = () => run(async () => {
    const key = boot?.app.push_public_key;
    if (!key) throw new Error("Phone notifications aren't set up on this server yet.");
    const reg = await navigator.serviceWorker.ready;
    const perm = await Notification.requestPermission();
    setPush(perm);
    if (perm !== "granted") throw new Error("Notifications were blocked in your browser settings.");
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(key) });
    await api.post("/api/app/push/subscribe", sub.toJSON());
  }, "Notifications are on for this device");
  return (
    <div className="col gap-16">
      <div className="card pad col gap-16">
        <div className="section-title">Sign-in methods</div>
        {(boot?.providers ?? []).map((p) => {
          const linked = me.data?.identities?.find((i: any) => i.provider === p.id);
          return (
            <div key={p.id} className="row">
              <span className="grow">{p.label}</span>
              {linked ? <><Badge tone="good">Linked{linked.email ? ` · ${linked.email}` : ""}</Badge><Button size="sm" variant="ghost" onClick={() => run(async () => { await fetch(`/auth/identities/${linked.id}`, { method: "DELETE" }).then(async (r) => { if (!r.ok) throw new Error((await r.json()).error); }); me.reload(); })}>Unlink</Button></> : p.enabled ? <a className="btn sm" href={`/auth/oidc/${p.id}/start?link=1&return=/app/settings/account`}>Link</a> : <span className="small faint">Not available on this server</span>}
            </div>
          );
        })}
      </div>
      <div className="card pad col gap-16">
        <div className="section-title">{boot?.user.has_password ? "Change password" : "Set a password"}</div>
        <div className="grid grid-2">
          {boot?.user.has_password && <input className="input" type="password" placeholder="Current password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />}
          <input className="input" type="password" placeholder="New password (8+ characters)" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} />
        </div>
        <div className="row"><span className="spacer" /><Button variant="primary" disabled={busy || pw.password.length < 8} onClick={() => run(async () => { await api.post("/auth/password/change", pw); setPw({ current: "", password: "" }); }, "Password saved")}>Save password</Button></div>
      </div>
      <div className="card pad row">
        <div className="grow"><b>Notifications on this device</b><div className="small muted">Get a ping when your team needs a decision or finishes something. On iPhone, add this app to your Home Screen first (Share → Add to Home Screen).</div></div>
        {push === "granted" ? <Badge tone="good">On</Badge> : <Button onClick={enablePush} disabled={busy || push === "unsupported"}>{push === "unsupported" ? "Not supported" : "Turn on"}</Button>}
      </div>
    </div>
  );
}

function urlB64(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}
