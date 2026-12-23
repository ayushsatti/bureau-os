import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useData } from "../lib/hooks";
import { ago } from "../lib/format";
import { Button, Empty, Loading, Markdown, PageHead, useAction, useConfirm } from "../components/ui";
import { I } from "../components/icons";

interface CompanyInfo {
  brief: { id: string; title: string; body: string; updated_at: string } | null;
  icps: { id: string; title: string; body: string }[];
  rules: { id: string; title: string; body: string }[];
  profile: Record<string, any>;
}

/** What every agent reads before it works: the company brief, ideal customer profiles and house rules. */
export default function Company() {
  const info = useData<CompanyInfo>("/api/app/company", ["record.changed", "knowledge.changed"]);
  const [rule, setRule] = useState("");
  const { busy, run } = useAction();
  const { confirm, el } = useConfirm();
  if (!info.data) return <div className="page"><Loading /></div>;
  const { brief, icps, rules } = info.data;

  return (
    <div className="page">
      {el}
      <PageHead
        sub="What every agent reads before it works."
        title={<>Company, ICPs <em>&amp; rules</em></>}
        actions={<Link className="btn" to="/app/onboarding?step=2"><I.refresh /> Fill the form again</Link>}
      />
      <div className="grid" style={{ gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: 20, alignItems: "start" }}>
        <div className="col gap-16">
          <div className="card pad">
            <div className="row mb-8">
              <b className="grow">Company brief</b>
              {brief && <span className="tiny faint">updated {ago(brief.updated_at)}</span>}
            </div>
            {brief ? <Markdown text={brief.body} /> : <Empty title="No brief yet" action={<Link className="btn primary" to="/app/onboarding?step=2">Open the form</Link>}>Fill the short company form and your AI writes it.</Empty>}
          </div>
          <div className="section-title">Ideal customer profiles ({icps.length})</div>
          {icps.length ? (
            <div className="grid grid-2" style={{ gap: 12 }}>
              {icps.map((i) => (
                <details key={i.id} className="card pad icp">
                  <summary><b>{i.title.replace(/^ICP:\s*/, "")}</b></summary>
                  <div className="mt-8 small"><Markdown text={i.body} /></div>
                </details>
              ))}
            </div>
          ) : (
            <div className="small muted">None yet. They're written from the company form.</div>
          )}
        </div>

        <div className="col gap-16">
          <div className="card pad col gap-16">
            <div>
              <b>House rules</b>
              <div className="small muted">Every agent follows these on every job. You can also type <span className="mono">/rule …</span> in the chat.</div>
            </div>
            <div className="row">
              <input className="input grow" value={rule} onChange={(e) => setRule(e.target.value)} placeholder="Never offer a discount over 10% without asking me" onKeyDown={(e) => e.key === "Enter" && rule.trim().length > 2 && run(async () => { await api.post("/api/v1/rules", { text: rule }); setRule(""); await info.reload(); }, "Rule added")} />
              <Button variant="primary" disabled={busy || rule.trim().length < 3} onClick={() => run(async () => { await api.post("/api/v1/rules", { text: rule }); setRule(""); await info.reload(); }, "Rule added")}>Add</Button>
            </div>
            {rules.length ? (
              <ol className="rules">
                {rules.map((r) => (
                  <li key={r.id}>
                    <span className="grow">{r.body}</span>
                    <Button variant="ghost" icon size="sm" aria-label="Remove rule" onClick={async () => { if (await confirm("Remove this rule?", true)) await run(async () => { await api.del(`/api/v1/rules/${r.id}`); await info.reload(); }); }}>
                      <I.trash />
                    </Button>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="small muted">No rules yet.</div>
            )}
          </div>
          <div className="callout small">Approvals still apply on top of rules: sending, paying, publishing, deleting and running commands wait for your yes unless you change that in Settings → Approvals.</div>
        </div>
      </div>
    </div>
  );
}
