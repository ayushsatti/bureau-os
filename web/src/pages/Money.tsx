import { useState } from "react";
import { api } from "../lib/api";
import { useData } from "../lib/hooks";
import { useBoot } from "../lib/store";
import { date, money } from "../lib/format";
import { Badge, Button, CopyButton, Drawer, Empty, Field, Loading, PageHead, Seg, StatusBadge, useAction, useConfirm } from "../components/ui";
import { I } from "../components/icons";

export default function Money() {
  const { boot } = useBoot();
  const cur = boot?.workspace?.settings?.currency ?? "USD";
  const [kind, setKind] = useState<"invoice" | "quote">("invoice");
  const [status, setStatus] = useState("");
  const list = useData<any[]>(`/api/v1/invoices?kind=${kind}&limit=200${status ? `&status=${status}` : ""}`, ["record.changed"], [kind, status]);
  const [open, setOpen] = useState<any | null>(null);
  const o = boot?.overview?.money;
  return (
    <div className="page">
      <PageHead title={<>Money</>} sub="Invoices, quotes and deposits. Your finance manager chases what's owed, politely, and tells you where you stand." actions={<Button variant="primary" onClick={() => setOpen({ kind })}><I.plus /> New {kind}</Button>} />
      <div className="grid grid-4 mb-16">
        <div className="card stat"><div className="label">Paid this month</div><div className="value">{money(o?.paid_this_month, cur, true)}</div></div>
        <div className="card stat"><div className="label">Owed to you</div><div className="value">{money(o?.outstanding, cur, true)}</div><div className="delta muted">{o?.outstanding_count ?? 0} invoices</div></div>
        <div className="card stat"><div className="label">Overdue</div><div className="value">{money(o?.overdue, cur, true)}</div>{o?.overdue_count ? <div className="delta bad">{o.overdue_count} overdue</div> : <div className="delta good">None overdue</div>}</div>
        <div className="card stat"><div className="label">Deposits not paid</div><div className="value">{o?.unpaid_deposits ?? 0}</div><div className="delta muted">{money(o?.unpaid_deposit_total, cur, true)}</div></div>
      </div>
      <div className="row mb-16 wrap">
        <Seg value={kind} onChange={(v) => { setKind(v); setStatus(""); }} options={[{ value: "invoice", label: "Invoices" }, { value: "quote", label: "Quotes" }]} />
        <Seg value={status} onChange={setStatus} options={kind === "invoice" ? [{ value: "", label: "All" }, { value: "draft", label: "Draft" }, { value: "sent", label: "Sent" }, { value: "overdue", label: "Overdue" }, { value: "paid", label: "Paid" }] : [{ value: "", label: "All" }, { value: "draft", label: "Draft" }, { value: "sent", label: "Sent" }, { value: "accepted", label: "Accepted" }, { value: "declined", label: "Declined" }]} />
      </div>
      {!list.data ? <Loading /> : list.data.length === 0 ? (
        <div className="card"><Empty title={`No ${kind}s here`}>Create one, or ask your CEO to "invoice Priya for the showroom design".</Empty></div>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Number</th><th>Client</th><th>Total</th><th>Status</th><th className="hide-mobile">{kind === "invoice" ? "Due" : "Sent"}</th></tr></thead>
            <tbody>
              {list.data.map((i) => (
                <tr key={i.id} className="click" onClick={() => setOpen(i)}>
                  <td><b>{i.number}</b> {i.sample && <Badge>sample</Badge>}</td>
                  <td>{i.contact_name ?? <span className="faint">—</span>}</td>
                  <td>{money(i.total, i.currency)}{i.deposit_amount > 0 && <div className="tiny faint">Deposit {money(i.deposit_amount, i.currency)} {i.deposit_paid ? "paid" : "not paid"}</div>}</td>
                  <td><StatusBadge status={i.status} /></td>
                  <td className="hide-mobile small muted">{kind === "invoice" ? date(i.due_date) : date(i.sent_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && <InvoiceDrawer inv={open} onClose={() => setOpen(null)} onSaved={() => { list.reload(); }} />}
    </div>
  );
}

function InvoiceDrawer({ inv, onClose, onSaved }: { inv: any; onClose: () => void; onSaved: () => void }) {
  const { boot } = useBoot();
  const contacts = useData<any[]>("/api/v1/contacts?limit=200");
  const [cur, setCur] = useState<any>(inv);
  const editable = !cur.id || cur.status === "draft";
  const [f, setF] = useState({
    kind: inv.kind ?? "invoice",
    contact_id: inv.contact_id ?? "",
    items: (inv.items as any[]) ?? [{ description: "", quantity: 1, unit_price: 0 }],
    tax_rate: inv.tax_rate ?? 0,
    deposit_amount: inv.deposit_amount ?? 0,
    due_date: inv.due_date ?? "",
    payment_link: inv.payment_link ?? "",
    notes: inv.notes ?? "",
    currency: inv.currency ?? boot?.workspace?.settings?.currency ?? "USD",
  });
  const { busy, run } = useAction();
  const { confirm, el } = useConfirm();
  const subtotal = f.items.reduce((s: number, i: any) => s + Number(i.quantity || 0) * Number(i.unit_price || 0), 0);
  const total = subtotal * (1 + Number(f.tax_rate || 0) / 100);
  const body = () => ({ ...f, contact_id: f.contact_id || null, due_date: f.due_date || null, payment_link: f.payment_link || null, tax_rate: Number(f.tax_rate), deposit_amount: Number(f.deposit_amount), items: f.items.filter((i: any) => i.description).map((i: any) => ({ description: i.description, quantity: Number(i.quantity), unit_price: Number(i.unit_price) })) });
  const save = () => run(async () => {
    const r = cur.id ? await api.patch(`/api/v1/invoices/${cur.id}`, body()) : await api.post("/api/v1/invoices", body());
    setCur(r);
    onSaved();
  }, "Saved");
  const refresh = async () => setCur(await api.get(`/api/v1/invoices/${cur.id}`));
  return (
    <Drawer open onClose={onClose} width={720} title={cur.id ? `${cur.kind === "quote" ? "Quote" : "Invoice"} ${cur.number}` : `New ${f.kind}`}
      footer={<>
        {cur.id && cur.status === "draft" && <Button variant="danger" onClick={async () => { if (await confirm("Delete this draft?", true)) await run(async () => { await api.del(`/api/v1/invoices/${cur.id}`); onSaved(); onClose(); }); }}><I.trash /></Button>}
        <span className="spacer" />
        {editable && <Button disabled={busy} onClick={save}>{cur.id ? "Save draft" : "Create draft"}</Button>}
        {cur.id && cur.status === "draft" && <Button variant="primary" disabled={busy} onClick={() => run(async () => { const r = await api.post(`/api/v1/invoices/${cur.id}/send`, {}); await refresh(); onSaved(); if (r.email?.status !== "sent") throw new Error(r.email?.error ?? "Saved as sent, but the email didn't go out."); }, "Sent to the client")}><I.send /> Send to client</Button>}
        {cur.id && cur.kind === "invoice" && ["sent", "partial", "overdue"].includes(cur.status) && <Button variant="primary" disabled={busy} onClick={() => run(async () => { await api.post(`/api/v1/invoices/${cur.id}/payments`, {}); await refresh(); onSaved(); }, "Marked as paid")}>Mark paid</Button>}
      </>}>
      {el}
      {cur.id && (
        <div className="row wrap mb-16">
          <StatusBadge status={cur.status} />
          {cur.status !== "draft" && <><a className="btn sm" href={cur.public_url} target="_blank" rel="noreferrer"><I.external /> Client view</a><CopyButton text={cur.public_url} label="Copy link" /></>}
          {cur.deposit_amount > 0 && !cur.deposit_paid && cur.status !== "draft" && <Button size="sm" onClick={() => run(async () => { await api.post(`/api/v1/invoices/${cur.id}/payments`, { deposit: true }); await refresh(); onSaved(); }, "Deposit recorded")}>Deposit received</Button>}
          {cur.balance > 0 && cur.status !== "draft" && <span className="small muted">Balance {money(cur.balance, cur.currency)}</span>}
        </div>
      )}
      <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }} className="col gap-16">
        <div className="grid grid-2">
          <Field label="Client"><select className="select" value={f.contact_id} onChange={(e) => setF({ ...f, contact_id: e.target.value })}><option value="">Choose…</option>{(contacts.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.email ? "" : " (no email)"}</option>)}</select></Field>
          {f.kind === "invoice" ? <Field label="Due date"><input className="input" type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></Field> : <Field label="Currency"><input className="input" value={f.currency} maxLength={3} onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase() })} /></Field>}
        </div>
        <div>
          <div className="section-title">Items</div>
          <div className="col gap-6">
            {f.items.map((it: any, idx: number) => (
              <div key={idx} className="row">
                <input className="input grow" placeholder="Description" value={it.description} onChange={(e) => setF({ ...f, items: f.items.map((x: any, i: number) => (i === idx ? { ...x, description: e.target.value } : x)) })} />
                <input className="input" style={{ width: 70 }} type="number" value={it.quantity} onChange={(e) => setF({ ...f, items: f.items.map((x: any, i: number) => (i === idx ? { ...x, quantity: e.target.value } : x)) })} aria-label="Quantity" />
                <input className="input" style={{ width: 110 }} type="number" value={it.unit_price} onChange={(e) => setF({ ...f, items: f.items.map((x: any, i: number) => (i === idx ? { ...x, unit_price: e.target.value } : x)) })} aria-label="Price" />
                {editable && <Button variant="ghost" icon onClick={() => setF({ ...f, items: f.items.filter((_: any, i: number) => i !== idx) })} aria-label="Remove line"><I.x /></Button>}
              </div>
            ))}
          </div>
          {editable && <Button size="sm" variant="ghost" className="mt-8" onClick={() => setF({ ...f, items: [...f.items, { description: "", quantity: 1, unit_price: 0 }] })}><I.plus /> Add line</Button>}
        </div>
        <div className="grid grid-3">
          <Field label="Tax %"><input className="input" type="number" value={f.tax_rate} onChange={(e) => setF({ ...f, tax_rate: e.target.value as any })} /></Field>
          <Field label="Deposit to book"><input className="input" type="number" value={f.deposit_amount} onChange={(e) => setF({ ...f, deposit_amount: e.target.value as any })} /></Field>
          <div className="field"><label>Total</label><div className="serif" style={{ fontSize: 30, lineHeight: 1.1 }}>{money(total, f.currency)}</div></div>
        </div>
        <Field label="Payment link" hint="Where the client pays: a Stripe Payment Link, PayPal.me, or your bank details page."><input className="input" value={f.payment_link} onChange={(e) => setF({ ...f, payment_link: e.target.value })} placeholder="https://" /></Field>
        <Field label="Notes on the document"><textarea className="textarea" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </fieldset>
    </Drawer>
  );
}
