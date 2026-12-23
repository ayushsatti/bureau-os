import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useData } from "../lib/hooks";
import { useBoot } from "../lib/store";
import { ago } from "../lib/format";
import { Badge, Button, Drawer, Empty, Field, Loading, PageHead, Seg, StatusBadge, useAction, CopyButton } from "../components/ui";
import { I } from "../components/icons";

export default function Inbox() {
  const { boot } = useBoot();
  const [status, setStatus] = useState("new");
  const list = useData<any[]>(`/api/v1/inbox?limit=100${status ? `&status=${status}` : ""}`, ["inbox.received", "record.changed"], [status]);
  const [open, setOpen] = useState<any | null>(null);
  const [log, setLog] = useState(false);
  const [setup, setSetup] = useState(false);
  const { busy, run } = useAction();
  return (
    <div className="page">
      <PageHead title={<>Inbox</>} sub="Customer messages from email, your website form, reviews and anything you log. Your client care manager drafts every reply."
        actions={<>
          <Button onClick={() => setSetup(true)}><I.link /> Connect email & form</Button>
          <Button onClick={() => setLog(true)}><I.plus /> Log a message</Button>
          <Button variant="primary" disabled={busy} onClick={() => run(() => api.post("/api/v1/jobs", { title: "Reply to new messages", brief: "Draft replies to every new message in the inbox.", skill: "client-replies" }), "Your team is drafting replies")}><I.spark /> Draft all replies</Button>
        </>} />
      <div className="mb-16"><Seg value={status} onChange={setStatus} options={[{ value: "new", label: "New" }, { value: "drafted", label: "Drafted" }, { value: "replied", label: "Replied" }, { value: "", label: "All" }]} /></div>
      {!list.data ? <Loading /> : list.data.length === 0 ? (
        <div className="card"><Empty title={status === "new" ? "Inbox zero" : "Nothing here"}>Connect your email and website form so messages arrive here automatically.</Empty></div>
      ) : (
        <div className="card">
          {list.data.map((m) => (
            <div key={m.id} className="list-row" onClick={() => setOpen(m)}>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row gap-6"><b className="ellipsis">{m.from_name || m.from_email || "Unknown"}</b> <Badge>{m.channel}</Badge> {m.sample ? <Badge>sample</Badge> : null}</div>
                <div className="small ellipsis">{m.subject}</div>
                <div className="small muted ellipsis">{m.body}</div>
              </div>
              <div className="col" style={{ alignItems: "flex-end", gap: 6 }}><span className="tiny faint">{ago(m.created_at)}</span><StatusBadge status={m.status} /></div>
            </div>
          ))}
        </div>
      )}
      {open && <MessageDrawer msg={open} onClose={() => setOpen(null)} onChange={list.reload} />}
      {log && <LogMessage onClose={() => setLog(false)} onSaved={() => { setLog(false); list.reload(); }} />}
      {setup && (
        <Drawer open onClose={() => setSetup(false)} title="Bring messages in">
          <div className="col gap-16">
            <div>
              <div className="section-title">Your website form</div>
              <p className="small muted">Send your contact form here (POST JSON with name, email, phone, message). New enquiries become leads and land in this inbox.</p>
              <div className="row"><code className="mono grow ellipsis">{location.origin}/api/public/forms/{boot?.workspace?.slug}</code><CopyButton text={`${location.origin}/api/public/forms/${boot?.workspace?.slug}`} /></div>
              <pre className="small mono" style={{ background: "var(--surface-2)", padding: 12, borderRadius: 10, whiteSpace: "pre-wrap" }}>{`<form onsubmit="event.preventDefault();fetch('${location.origin}/api/public/forms/${boot?.workspace?.slug}',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(this)))}).then(()=>this.innerHTML='Thanks!')">
  <input name="name" placeholder="Name"> <input name="email" type="email" required placeholder="Email">
  <textarea name="message" required></textarea> <button>Send</button>
</form>`}</pre>
            </div>
            <div>
              <div className="section-title">Your email</div>
              <p className="small muted">Point your email provider's inbound webhook (Postmark, Mailgun, SendGrid or Cloudflare Email Routing) at this address. Keep it private.</p>
              <div className="row"><code className="mono grow ellipsis">{location.origin}/api/inbound/email/{boot?.workspace?.settings?.inbound_token}</code><CopyButton text={`${location.origin}/api/inbound/email/${boot?.workspace?.settings?.inbound_token}`} /></div>
            </div>
            <div className="callout small">Replies go out through the email you set in Settings → Email, so clients see your address.</div>
          </div>
        </Drawer>
      )}
    </div>
  );
}

function MessageDrawer({ msg, onClose, onChange }: { msg: any; onClose: () => void; onChange: () => void }) {
  const [m, setM] = useState(msg);
  const [draft, setDraft] = useState(msg.draft_reply ?? "");
  const { busy, run } = useAction();
  useEffect(() => setDraft(m.draft_reply ?? ""), [m.draft_reply]);
  const reload = async () => setM(await api.get(`/api/v1/inbox/${m.id}`));
  return (
    <Drawer open onClose={onClose} width={680} title={m.subject || "Message"}
      footer={<>
        <Button onClick={() => run(async () => { await api.patch(`/api/v1/inbox/${m.id}`, { status: "done" }); onChange(); onClose(); })}>Mark done</Button>
        <span className="spacer" />
        <Button disabled={busy} onClick={() => run(async () => { await api.post("/api/v1/jobs", { title: `Reply to ${m.from_name || m.from_email}`, brief: `Draft a reply to inbox message ${m.id}. Save it with inbox_save_draft.`, skill: "client-replies" }); }, "Drafting a reply…")}><I.spark /> Draft with AI</Button>
        <Button variant="primary" disabled={busy || !draft.trim() || !m.from_email} onClick={() => run(async () => { const r = await api.post(`/api/v1/inbox/${m.id}/reply`, { body: draft }); await reload(); onChange(); if (r.email?.status !== "sent") throw new Error(r.email?.error ?? "Not sent"); }, "Reply sent")}><I.send /> Send reply</Button>
      </>}>
      <div className="col gap-16">
        <div className="row"><b>{m.from_name}</b><span className="muted small">{m.from_email}</span><span className="spacer" /><Badge>{m.channel}</Badge><StatusBadge status={m.status} /></div>
        <div className="card pad" style={{ whiteSpace: "pre-wrap" }}>{m.body}</div>
        <Field label="Your reply" hint={m.draft_reply ? "Drafted by your team. Edit anything before sending." : undefined}>
          <textarea className="textarea" rows={8} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Write a reply, or press Draft with AI" />
        </Field>
        {!m.from_email && <div className="small muted">No email address on this message, so copy the reply and send it where it came from.</div>}
      </div>
    </Drawer>
  );
}

function LogMessage({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ channel: "whatsapp", from_name: "", from_email: "", subject: "", body: "" });
  const { busy, run } = useAction();
  return (
    <Drawer open onClose={onClose} title="Log a message" footer={<Button variant="primary" disabled={busy || !f.body} onClick={() => run(async () => { await api.post("/api/v1/inbox", { ...f, from_email: f.from_email || undefined }); onSaved(); }, "Added")}>Add to inbox</Button>}>
      <div className="col gap-16">
        <Field label="Where did it come from?"><select className="select" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>{["whatsapp", "phone", "email", "social", "review", "other"].map((c) => <option key={c}>{c}</option>)}</select></Field>
        <div className="grid grid-2">
          <Field label="Name"><input className="input" value={f.from_name} onChange={(e) => setF({ ...f, from_name: e.target.value })} /></Field>
          <Field label="Email (optional)"><input className="input" value={f.from_email} onChange={(e) => setF({ ...f, from_email: e.target.value })} /></Field>
        </div>
        <Field label="Subject"><input className="input" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
        <Field label="Message"><textarea className="textarea" rows={6} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder="Paste what they said" /></Field>
      </div>
    </Drawer>
  );
}
