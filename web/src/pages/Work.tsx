import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useData } from "../lib/hooks";
import { ago, dateTime, usd } from "../lib/format";
import { AgentAvatar, Button, Drawer, Empty, Loading, Markdown, PageHead, Seg, StatusBadge, useAction, AutoTextarea } from "../components/ui";
import { QuestionCard, type Question } from "../components/QuestionCard";
import { I } from "../components/icons";

export function Questions() {
  const [tab, setTab] = useState<"open" | "answered">("open");
  const q = useData<Question[]>(`/api/v1/questions?status=${tab}`, ["question.created", "question.answered"], [tab]);
  return (
    <div className="page narrow">
      <PageHead title={<>Decisions <em>for you</em></>} sub="Only the things that are yours to decide: approvals for emails, invoices and posts, and questions your team can't answer alone." actions={<Seg value={tab} onChange={setTab} options={[{ value: "open", label: "Waiting" }, { value: "answered", label: "Answered" }]} />} />
      {!q.data ? <Loading /> : q.data.length === 0 ? (
        <div className="card"><Empty title={tab === "open" ? "Nothing needs you" : "No answered decisions yet"}>{tab === "open" ? "When the team needs a decision, it lands here and on your phone." : ""}</Empty></div>
      ) : (
        <div className="col gap-16">{q.data.map((x) => <QuestionCard key={x.id} q={x} onDone={q.reload} />)}</div>
      )}
    </div>
  );
}

export default function Work() {
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<"active" | "done" | "all">("active");
  const status = filter === "active" ? "queued,running,waiting,blocked" : filter === "done" ? "done,failed,cancelled" : "";
  const jobs = useData<any[]>(`/api/v1/jobs?top_level=true&limit=100${status ? `&status=${status}` : ""}`, ["job.updated", "job.created"], [filter]);
  const [newJob, setNewJob] = useState(false);
  const open = params.get("job");
  return (
    <div className="page">
      <PageHead title={<>The <em>work</em></>} sub="Everything your team is doing and has done, with every step they took." actions={<><Seg value={filter} onChange={setFilter} options={[{ value: "active", label: "In progress" }, { value: "done", label: "Finished" }, { value: "all", label: "All" }]} /><Button variant="primary" onClick={() => setNewJob(true)}><I.plus /> Give the team work</Button></>} />
      {!jobs.data ? <Loading /> : jobs.data.length === 0 ? (
        <div className="card"><Empty title={filter === "active" ? "Nothing running" : "No finished work yet"}>Ask your CEO for something on Home, or give the team a job here.</Empty></div>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Work</th><th className="hide-mobile">Who</th><th>Status</th><th className="hide-mobile">Started</th><th className="hide-mobile">Cost</th></tr></thead>
            <tbody>
              {jobs.data.map((j) => (
                <tr key={j.id} className="click" onClick={() => setParams({ job: j.id })}>
                  <td>
                    <div style={{ fontWeight: 550 }}>{j.title}</div>
                    <div className="tiny faint">{j.children > 0 ? `${j.children} sub-jobs · ` : ""}{j.origin === "schedule" ? "Routine" : j.origin === "api" || j.origin === "mcp" ? "Via API" : j.origin === "owner" ? "From you" : "From the team"}</div>
                  </td>
                  <td className="hide-mobile"><div className="row gap-6"><AgentAvatar name={j.agent_name} color={j.agent_color} size="sm" /> {j.agent_name}</div></td>
                  <td><StatusBadge status={j.status} /></td>
                  <td className="hide-mobile small muted">{ago(j.created_at)}</td>
                  <td className="hide-mobile small muted">{usd(j.cost_usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && <JobDrawer id={open} onClose={() => setParams({})} onOpen={(id) => setParams({ job: id })} />}
      {newJob && <NewJob onClose={() => setNewJob(false)} onCreated={(id) => { setNewJob(false); setParams({ job: id }); }} />}
    </div>
  );
}

export function JobDrawer({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const job = useData<any>(`/api/v1/jobs/${id}`, ["job.updated", "job.step"], [id]);
  const { busy, run } = useAction();
  const j = job.data;
  return (
    <Drawer open onClose={onClose} width={680} title={j ? j.title : "Loading…"}
      footer={j && <>
        {j.parent_job_id && <Button onClick={() => onOpen(j.parent_job_id)}><I.back /> Parent job</Button>}
        <span className="spacer" />
        {["failed", "blocked"].includes(j.status) && <Button disabled={busy} onClick={() => run(() => api.post(`/api/v1/jobs/${id}/retry`), "Retrying")}><I.refresh /> Retry</Button>}
        {["queued", "running", "waiting", "blocked"].includes(j.status) && <Button variant="danger" disabled={busy} onClick={() => run(() => api.post(`/api/v1/jobs/${id}/cancel`), "Stopped")}><I.stop /> Stop</Button>}
      </>}>
      {!j ? <Loading /> : (
        <div className="col gap-16">
          <div className="row wrap">
            {j.agent && <span className="row gap-6"><AgentAvatar name={j.agent.name} color={j.agent.color} size="sm" /> {j.agent.name}</span>}
            <StatusBadge status={j.status} />
            <span className="small muted">{dateTime(j.created_at)} · {j.turns} steps · {usd(j.cost_usd)}{j.revisions ? ` · revised ${j.revisions}×` : ""}</span>
          </div>
          {j.error && <div className="banner">{j.error}</div>}
          {j.result && <div className="card pad"><div className="section-title">Result</div><Markdown text={j.result} /></div>}
          {j.documents?.length > 0 && <div className="row wrap">{j.documents.map((d: any) => <Link key={d.id} className="btn sm" to={`/app/reports/${d.id}`}><I.report /> {d.title}</Link>)}</div>}
          {j.questions?.length > 0 && <div className="small">Questions asked: {j.questions.map((q: any) => <span key={q.id} className="badge" style={{ marginRight: 6 }}>{q.title} · {q.status}</span>)}</div>}
          {j.children?.length > 0 && (
            <div>
              <div className="section-title">Handed out ({j.children.length})</div>
              <div className="card">
                {j.children.map((c: any) => (
                  <div key={c.id} className="list-row" onClick={() => onOpen(c.id)}>
                    <AgentAvatar name={c.agent_name} color={c.agent_color} size="sm" live={c.status === "running"} />
                    <div className="grow"><div className="small" style={{ fontWeight: 550 }}>{c.title}</div><div className="tiny faint">{c.agent_name}{c.revisions ? ` · sent back ${c.revisions}×` : ""}</div></div>
                    <StatusBadge status={c.status} />
                  </div>
                ))}
              </div>
            </div>
          )}
          <details>
            <summary className="section-title" style={{ cursor: "pointer" }}>Brief</summary>
            <pre className="small" style={{ whiteSpace: "pre-wrap", fontFamily: "var(--sans)" }}>{j.brief}</pre>
          </details>
          <div>
            <div className="section-title">Steps</div>
            <div className="steps">
              {j.steps.map((s: any, i: number) => (
                <div key={i} className={`step ${s.kind}`}>
                  <div><b>{s.kind === "tool" ? prettyTool(s.name) : s.kind === "note" ? "Thinking out loud" : s.kind === "delegate" ? "Started workers" : s.kind === "result" ? "Finished" : s.kind === "error" ? "Problem" : s.kind}</b> <span className="tiny faint">{ago(s.created_at)}</span></div>
                  {s.detail && s.kind !== "result" && <pre>{s.detail}</pre>}
                </div>
              ))}
              {!j.steps.length && <div className="small muted">Not started yet.</div>}
            </div>
          </div>
        </div>
      )}
    </Drawer>
  );
}

const prettyTool = (n: string) => (n ?? "").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

function NewJob({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const team = useData<any[]>("/api/v1/team");
  const skills = useData<any[]>("/api/v1/skills");
  const [f, setF] = useState({ title: "", brief: "", agent_id: "", skill: "" });
  const { busy, run } = useAction();
  return (
    <Drawer open onClose={onClose} title="Give the team work" footer={<Button variant="primary" disabled={busy || !f.title || !f.brief} onClick={() => run(async () => { const j = await api.post("/api/v1/jobs", { ...f, agent_id: f.agent_id || undefined, skill: f.skill || undefined }); onCreated(j.id); }, "Started")}>Start</Button>}>
      <div className="col gap-16">
        <div className="field"><label>What's the job?</label><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Follow up with everyone who enquired last week" /></div>
        <div className="field"><label>Details</label><AutoTextarea className="textarea" value={f.brief} onChange={(e) => setF({ ...f, brief: e.target.value })} placeholder="Context, what good looks like, anything to avoid" /></div>
        <div className="grid grid-2">
          <div className="field"><label>Who</label><select className="select" value={f.agent_id} onChange={(e) => setF({ ...f, agent_id: e.target.value })}><option value="">CEO decides</option>{(team.data ?? []).filter((a) => a.kind === "manager" && a.active).map((a) => <option key={a.id} value={a.id}>{a.name} ({a.title})</option>)}</select></div>
          <div className="field"><label>Skill (optional)</label><select className="select" value={f.skill} onChange={(e) => setF({ ...f, skill: e.target.value })}><option value="">Any</option>{(skills.data ?? []).filter((s) => s.enabled).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select></div>
        </div>
      </div>
    </Drawer>
  );
}
