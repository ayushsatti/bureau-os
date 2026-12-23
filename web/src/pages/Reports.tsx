import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useData } from "../lib/hooks";
import { ago, date } from "../lib/format";
import { Badge, Button, Empty, Loading, Markdown, PageHead, useAction, useConfirm } from "../components/ui";
import { ChartSpec } from "../components/charts";
import { I } from "../components/icons";

export function Reports() {
  const docs = useData<any[]>("/api/v1/documents?limit=100", ["document.created", "record.changed"]);
  const team = useData<any[]>("/api/v1/team?include_workers=true");
  const who = (id: string) => team.data?.find((a) => a.id === id);
  return (
    <div className="page">
      <PageHead title={<>Reports <em>&amp; plans</em></>} sub="Results drawn as numbers, charts and checklists, written by the manager who did the work." />
      {!docs.data ? <Loading /> : docs.data.length === 0 ? (
        <div className="card"><Empty title="No reports yet">Ask your CEO "How did we do on money this month?" and a report lands here.</Empty></div>
      ) : (
        <div className="grid grid-3">
          {docs.data.map((d) => {
            const a = who(d.agent_id);
            return (
              <Link key={d.id} to={`/app/reports/${d.id}`} className="card pad" style={{ textDecoration: "none", display: "flex", flexDirection: "column", gap: 8 }}>
                <div className="row gap-6">
                  <Badge tone={d.kind === "plan" ? "info" : "brand"}>{d.kind}</Badge>
                  {d.pinned ? <Badge tone="warn">Pinned</Badge> : null}
                  <span className="spacer" />
                  <span className="tiny faint">{ago(d.created_at)}</span>
                </div>
                <div className="serif" style={{ fontSize: 24, lineHeight: 1.15 }}>{d.title}</div>
                <div className="small muted" style={{ display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{d.summary}</div>
                {a && <div className="tiny faint">By {a.kind === "worker" ? a.name.replace("'s workers", "'s team") : a.name}</div>}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ReportView() {
  const { id } = useParams();
  const doc = useData<any>(`/api/v1/documents/${id}`, [], [id]);
  const { run } = useAction();
  const { confirm, el } = useConfirm();
  const d = doc.data;
  if (!d) return <div className="page narrow"><Loading /></div>;
  const data = d.data ?? {};
  return (
    <div className="page narrow">
      {el}
      <div className="row mb-16">
        <Link to="/app/reports" className="btn sm ghost"><I.back /> Reports</Link>
        <span className="spacer" />
        <Button size="sm" onClick={() => run(async () => { await api.patch(`/api/v1/documents/${d.id}`, { pinned: !d.pinned }); doc.reload(); })}>{d.pinned ? "Unpin" : "Pin"}</Button>
        <Button size="sm" onClick={() => window.print()}>Print / PDF</Button>
        <Button size="sm" variant="danger" onClick={async () => { if (await confirm("Delete this report?", true)) await run(async () => { await api.del(`/api/v1/documents/${d.id}`); history.back(); }); }}><I.trash /></Button>
      </div>
      <div className="small muted">{d.kind === "plan" ? "Plan" : "Report"} · {date(d.created_at, { dateStyle: "medium" } as any)}</div>
      <h1 className="page-title" style={{ marginTop: 6 }}>{d.title}</h1>
      {d.summary && <p className="page-sub" style={{ fontSize: 16 }}>{d.summary}</p>}
      {data.stats?.length > 0 && (
        <div className="grid grid-4 mt-24">
          {data.stats.map((s: any, i: number) => (
            <div key={i} className="card stat">
              <div className="label">{s.label}</div>
              <div className="value">{s.value}</div>
              {s.delta && <div className={`delta ${s.tone === "good" ? "good" : s.tone === "bad" ? "bad" : ""}`}>{s.delta}</div>}
            </div>
          ))}
        </div>
      )}
      {data.charts?.length > 0 && (
        <div className="col gap-16 mt-24">
          {data.charts.map((c: any, i: number) => <div key={i} className="card pad"><ChartSpec chart={c} /></div>)}
        </div>
      )}
      {data.checklist?.length > 0 && (
        <div className="card pad mt-24">
          <div className="section-title">Checklist</div>
          <ul className="checklist">
            {data.checklist.map((c: any, i: number) => (
              <li key={i}><span className={`box ${c.done ? "done" : ""}`}>{c.done ? "✓" : ""}</span><span style={c.done ? { textDecoration: "line-through", color: "var(--muted)" } : undefined}>{c.text}</span></li>
            ))}
          </ul>
        </div>
      )}
      {d.body && <div className="card pad mt-24"><Markdown text={d.body} /></div>}
      {d.job_id && <div className="small muted mt-16"><Link to={`/app/work?job=${d.job_id}`}>See how this was made</Link></div>}
    </div>
  );
}
