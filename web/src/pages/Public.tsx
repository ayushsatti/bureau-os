import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../lib/api";
import { date, money } from "../lib/format";
import { Badge, Button, StatusBadge } from "../components/ui";

/** The page a client sees when they open an invoice or quote link. */
export function PublicDoc() {
  const { kind, token } = useParams();
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.get(`/api/public/doc/${kind}/${token}`).then(setD).catch((e) => setError(e.message));
  useEffect(() => void load(), [kind, token]);
  if (error) return <div className="doc-page"><div className="card doc"><h1 className="page-title">Not available</h1><p className="muted">{error}</p></div></div>;
  if (!d) return <div className="doc-page"><span className="spinner" /></div>;
  const doc = d.doc;
  const brand = d.business.brand ?? {};
  const decide = async (decision: "accept" | "decline") => {
    setBusy(true);
    try {
      await api.post(`/api/public/doc/quote/${token}/${decision}`);
      await load();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="doc-page">
      <div className="card doc">
        <div className="row top">
          <div className="grow">
            <span className="monogram lg" style={{ background: brand.color ?? "var(--brand)" }}>{brand.monogram ?? d.business.name.slice(0, 1)}</span>
            <h2 className="mt-16">{d.business.name}</h2>
            {d.business.website && <a className="small muted" href={d.business.website}>{d.business.website.replace(/^https?:\/\//, "")}</a>}
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="serif" style={{ fontSize: 34 }}>{doc.kind === "quote" ? "Quote" : "Invoice"}</div>
            <div className="muted">{doc.number}</div>
            <div className="mt-8"><StatusBadge status={doc.status} /></div>
          </div>
        </div>
        <div className="grid grid-2 mt-24 small">
          <div><div className="muted">For</div><b>{d.contact?.name}</b>{d.contact?.company && <div>{d.contact.company}</div>}</div>
          <div style={{ textAlign: "right" }}><div className="muted">Issued</div><b>{date(doc.issue_date, { dateStyle: "medium" } as any)}</b>{doc.due_date && <><div className="muted mt-8">Due</div><b>{date(doc.due_date, { dateStyle: "medium" } as any)}</b></>}</div>
        </div>
        <table className="table mt-24">
          <thead><tr><th>Item</th><th style={{ textAlign: "right" }}>Qty</th><th style={{ textAlign: "right" }}>Price</th><th style={{ textAlign: "right" }}>Amount</th></tr></thead>
          <tbody>
            {doc.items.map((i: any, idx: number) => (
              <tr key={idx}><td>{i.description}</td><td style={{ textAlign: "right" }}>{i.quantity}</td><td style={{ textAlign: "right" }}>{money(i.unit_price, doc.currency)}</td><td style={{ textAlign: "right" }}>{money(i.quantity * i.unit_price, doc.currency)}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="col mt-16" style={{ alignItems: "flex-end", gap: 4 }}>
          <div className="row small"><span className="muted">Subtotal</span><b style={{ minWidth: 110, textAlign: "right" }}>{money(doc.subtotal, doc.currency)}</b></div>
          {doc.tax > 0 && <div className="row small"><span className="muted">Tax ({doc.tax_rate}%)</span><b style={{ minWidth: 110, textAlign: "right" }}>{money(doc.tax, doc.currency)}</b></div>}
          <div className="row"><span>Total</span><span className="serif" style={{ fontSize: 32, minWidth: 110, textAlign: "right" }}>{money(doc.total, doc.currency)}</span></div>
          {doc.amount_paid > 0 && <div className="row small"><span className="muted">Paid</span><b style={{ minWidth: 110, textAlign: "right" }}>{money(doc.amount_paid, doc.currency)}</b></div>}
          {doc.deposit_amount > 0 && <div className="small">Deposit to book: <b>{money(doc.deposit_amount, doc.currency)}</b> <Badge tone={doc.deposit_paid ? "good" : "warn"}>{doc.deposit_paid ? "received" : "due now"}</Badge></div>}
        </div>
        {doc.notes && <p className="small muted mt-24" style={{ whiteSpace: "pre-wrap" }}>{doc.notes}</p>}
        <div className="row mt-24 wrap">
          {doc.kind === "quote" && doc.status === "sent" && <><Button variant="primary" size="lg" disabled={busy} onClick={() => decide("accept")}>Accept quote</Button><Button size="lg" disabled={busy} onClick={() => decide("decline")}>Decline</Button></>}
          {doc.kind === "invoice" && doc.payment_link && doc.status !== "paid" && /^https:\/\//.test(doc.payment_link) && <a className="btn primary lg" href={doc.payment_link} target="_blank" rel="noreferrer noopener">Pay {money(doc.total - doc.amount_paid, doc.currency)}</a>}
          <Button size="lg" onClick={() => window.print()}>Download PDF</Button>
        </div>
      </div>
    </div>
  );
}
