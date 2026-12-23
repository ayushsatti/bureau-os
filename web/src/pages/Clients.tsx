import { useState } from "react";
import { api } from "../lib/api";
import { useData } from "../lib/hooks";
import { useBoot } from "../lib/store";
import { ago, money, STATUS_TONE } from "../lib/format";
import { Badge, Button, Drawer, Empty, Field, Loading, PageHead, Seg, useAction, useConfirm, StatusBadge } from "../components/ui";
import { I } from "../components/icons";

const STAGES = [
  ["new", "New"],
  ["qualified", "Qualified"],
  ["proposal", "Proposal"],
  ["negotiation", "Negotiation"],
  ["won", "Won"],
  ["lost", "Lost"],
] as const;

export default function Clients() {
  const [view, setView] = useState<"pipeline" | "contacts">("pipeline");
  return (
    <div className="page wide" style={{ maxWidth: 1400 }}>
      <PageHead title={<>Clients <em>&amp; deals</em></>} sub="Every lead and client, and where each deal stands. Your sales manager keeps this moving." actions={<Seg value={view} onChange={setView} options={[{ value: "pipeline", label: "Pipeline" }, { value: "contacts", label: "Contacts" }]} />} />
      {view === "pipeline" ? <Pipeline /> : <Contacts />}
    </div>
  );
}

function Pipeline() {
  const { boot } = useBoot();
  const cur = boot?.workspace?.settings?.currency ?? "USD";
  const deals = useData<any[]>("/api/v1/deals?limit=200", ["record.changed"]);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [edit, setEdit] = useState<any | null>(null);
  const { run } = useAction();
  const move = (id: string, stage: string) =>
    run(async () => {
      deals.setData((d) => d?.map((x) => (x.id === id ? { ...x, stage } : x)) ?? null);
      await api.patch(`/api/v1/deals/${id}`, { stage });
    });
  if (!deals.data) return <Loading />;
  return (
    <>
      <div className="row mb-16"><span className="spacer" /><Button variant="primary" onClick={() => setEdit({})}><I.plus /> New deal</Button></div>
      <div className="kanban">
        {STAGES.map(([stage, label]) => {
          const items = deals.data!.filter((d) => d.stage === stage);
          const total = items.reduce((s, d) => s + d.value, 0);
          return (
            <div key={stage} className={`lane ${over === stage ? "drop" : ""}`} onDragOver={(e) => (e.preventDefault(), setOver(stage))} onDragLeave={() => setOver(null)} onDrop={() => { if (drag) void move(drag, stage); setOver(null); setDrag(null); }}>
              <div className="lane-head">{label} <span className="badge">{items.length}</span><span className="spacer" /><span className="small muted">{money(total, cur, true)}</span></div>
              {items.map((d) => (
                <div key={d.id} className="item" draggable onDragStart={() => setDrag(d.id)} onClick={() => setEdit(d)}>
                  <div style={{ fontWeight: 600 }}>{d.title}</div>
                  <div className="row small muted mt-8"><span className="grow ellipsis">{d.contact_name ?? "No contact"}</span><b style={{ color: "var(--ink)" }}>{money(d.value, cur, true)}</b></div>
                  <div className="tiny faint mt-8">Updated {ago(d.updated_at)}</div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {edit && <DealDrawer deal={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); deals.reload(); }} />}
    </>
  );
}

function DealDrawer({ deal, onClose, onSaved }: { deal: any; onClose: () => void; onSaved: () => void }) {
  const contacts = useData<any[]>("/api/v1/contacts?limit=200");
  const [f, setF] = useState({ title: deal.title ?? "", value: deal.value ?? 0, stage: deal.stage ?? "new", contact_id: deal.contact_id ?? "", expected_close: deal.expected_close ?? "", notes: deal.notes ?? "" });
  const { busy, run } = useAction();
  const { confirm, el } = useConfirm();
  const save = () => run(async () => {
    const body = { ...f, value: Number(f.value), contact_id: f.contact_id || null, expected_close: f.expected_close || null };
    if (deal.id) await api.patch(`/api/v1/deals/${deal.id}`, body);
    else await api.post("/api/v1/deals", body);
    onSaved();
  }, "Saved");
  return (
    <Drawer open onClose={onClose} title={deal.id ? deal.title : "New deal"} footer={<>{deal.id && <Button variant="danger" onClick={async () => { if (await confirm("Delete this deal?", true)) await run(async () => { await api.del(`/api/v1/deals/${deal.id}`); onSaved(); }); }}><I.trash /></Button>}<span className="spacer" /><Button variant="primary" disabled={busy || !f.title} onClick={save}>Save</Button></>}>
      {el}
      <div className="col gap-16">
        <Field label="Deal"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <div className="grid grid-2">
          <Field label="Value"><input className="input" type="number" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value as any })} /></Field>
          <Field label="Stage"><select className="select" value={f.stage} onChange={(e) => setF({ ...f, stage: e.target.value })}>{STAGES.map(([s, l]) => <option key={s} value={s}>{l}</option>)}</select></Field>
        </div>
        <Field label="Contact"><select className="select" value={f.contact_id} onChange={(e) => setF({ ...f, contact_id: e.target.value })}><option value="">None</option>{(contacts.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.company ? ` (${c.company})` : ""}</option>)}</select></Field>
        <Field label="Expected close"><input className="input" type="date" value={f.expected_close} onChange={(e) => setF({ ...f, expected_close: e.target.value })} /></Field>
        <Field label="Notes"><textarea className="textarea" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Drawer>
  );
}

function Contacts() {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const list = useData<any[]>(`/api/v1/contacts?limit=200${q ? `&q=${encodeURIComponent(q)}` : ""}${kind ? `&kind=${kind}` : ""}`, ["record.changed"], [q, kind]);
  const [open, setOpen] = useState<any | null>(null);
  return (
    <>
      <div className="row mb-16 wrap">
        <div style={{ position: "relative", flex: "1 1 260px", maxWidth: 380 }}>
          <input className="input" placeholder="Search name, email, company, notes" value={q} onChange={(e) => setQ(e.target.value)} style={{ paddingLeft: 34 }} />
          <I.search style={{ position: "absolute", left: 10, top: 10, width: 16, color: "var(--faint)" }} />
        </div>
        <Seg value={kind} onChange={setKind} options={[{ value: "", label: "All" }, { value: "lead", label: "Leads" }, { value: "customer", label: "Customers" }]} />
        <span className="spacer" />
        <Button variant="primary" onClick={() => setOpen({})}><I.plus /> Add contact</Button>
      </div>
      {!list.data ? <Loading /> : list.data.length === 0 ? (
        <div className="card"><Empty title="No contacts yet">Add your clients, or let leads arrive from your website form and inbox.</Empty></div>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th className="hide-mobile">Company</th><th>Type</th><th className="hide-mobile">Score</th><th className="hide-mobile">Updated</th></tr></thead>
            <tbody>
              {list.data.map((c) => (
                <tr key={c.id} className="click" onClick={() => setOpen(c)}>
                  <td><div style={{ fontWeight: 550 }}>{c.name}</div><div className="tiny faint">{c.email}</div></td>
                  <td className="hide-mobile">{c.company}</td>
                  <td><Badge tone={STATUS_TONE[c.kind]}>{c.kind}</Badge> {c.sample && <Badge>sample</Badge>}</td>
                  <td className="hide-mobile">{c.score ?? <span className="faint">—</span>}</td>
                  <td className="hide-mobile small muted">{ago(c.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && <ContactDrawer contact={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); list.reload(); }} />}
    </>
  );
}

function ContactDrawer({ contact, onClose, onSaved }: { contact: any; onClose: () => void; onSaved: () => void }) {
  const full = useData<any>(contact.id ? `/api/v1/contacts/${contact.id}` : null);
  const [f, setF] = useState({ name: contact.name ?? "", email: contact.email ?? "", phone: contact.phone ?? "", company: contact.company ?? "", kind: contact.kind ?? "lead", notes: contact.notes ?? "" });
  const { busy, run } = useAction();
  const { confirm, el } = useConfirm();
  const save = () => run(async () => {
    const body = { ...f, email: f.email || null, phone: f.phone || null, company: f.company || null };
    if (contact.id) await api.patch(`/api/v1/contacts/${contact.id}`, body);
    else await api.post("/api/v1/contacts", body);
    onSaved();
  }, "Saved");
  return (
    <Drawer open onClose={onClose} title={contact.id ? contact.name : "Add contact"} footer={<>{contact.id && <Button variant="danger" onClick={async () => { if (await confirm(`Delete ${contact.name}?`, true)) await run(async () => { await api.del(`/api/v1/contacts/${contact.id}`); onSaved(); }); }}><I.trash /></Button>}<span className="spacer" /><Button variant="primary" disabled={busy || !f.name} onClick={save}>Save</Button></>}>
      {el}
      <div className="col gap-16">
        <div className="grid grid-2">
          <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Type"><select className="select" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="lead">Lead</option><option value="customer">Customer</option><option value="partner">Partner</option><option value="other">Other</option></select></Field>
          <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Phone"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        </div>
        <Field label="Company"><input className="input" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></Field>
        <Field label="Notes"><textarea className="textarea" rows={5} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        {full.data && (
          <>
            {full.data.deals?.length > 0 && <div><div className="section-title">Deals</div>{full.data.deals.map((d: any) => <div key={d.id} className="row small"><span className="grow">{d.title}</span><Badge>{d.stage}</Badge></div>)}</div>}
            {full.data.invoices?.length > 0 && <div><div className="section-title">Invoices & quotes</div>{full.data.invoices.map((i: any) => <div key={i.id} className="row small"><span className="grow">{i.number}</span><b>{money(i.total)}</b><StatusBadge status={i.status} /></div>)}</div>}
            {full.data.messages?.length > 0 && <div><div className="section-title">Messages</div>{full.data.messages.map((m: any) => <div key={m.id} className="row small"><span className="grow ellipsis">{m.subject || "(no subject)"}</span><span className="faint">{ago(m.created_at)}</span></div>)}</div>}
          </>
        )}
      </div>
    </Drawer>
  );
}
