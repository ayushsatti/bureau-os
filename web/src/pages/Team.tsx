import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useData } from "../lib/hooks";
import { useBoot, isAdmin } from "../lib/store";
import { usd } from "../lib/format";
import { AgentAvatar, Badge, Button, Drawer, Field, PageHead, Seg, Toggle, useAction, Loading } from "../components/ui";
import { Sparkline } from "../components/charts";
import { I } from "../components/icons";

const AREA_LABEL: Record<string, string> = { support: "Clients", sales: "Sales", money: "Money", marketing: "Marketing", operations: "Operations", general: "Leadership" };

export default function Team() {
  const { boot } = useBoot();
  const nav = useNavigate();
  const team = useData<any[]>("/api/v1/team?include_workers=true", ["team.changed"]);
  const jobs = useData<any[]>("/api/v1/jobs?status=queued,running,waiting&limit=100", ["job.updated", "job.created"]);
  const cards = useData<any[]>("/api/app/scorecards", ["job.updated"]);
  const [view, setView] = useState<"map" | "scores">("map");
  const [edit, setEdit] = useState<any | null>(null);
  const [adding, setAdding] = useState(false);

  if (!team.data) return <div className="page"><Loading /></div>;
  const ceo = team.data.find((a) => a.kind === "ceo");
  const managers = team.data.filter((a) => a.kind === "manager" && a.active);
  const off = team.data.filter((a) => a.kind === "manager" && !a.active);
  const busy = (id: string) => (jobs.data ?? []).filter((j) => j.agent_id === id || team.data!.find((w) => w.id === j.agent_id)?.parent_id === id);
  if (!ceo)
    return (
      <div className="page narrow">
        <PageHead title={<>Your <em>team</em></>} sub="Your team hasn't been built yet." actions={<Button variant="primary" onClick={() => nav("/app/onboarding")}>Build my team</Button>} />
      </div>
    );

  return (
    <div className="page">
      <PageHead
        title={<>Your <em>team</em></>}
        sub="You talk to the CEO. Managers run each part of the business, start their own workers and check their work before it reaches you."
        actions={
          <>
            <Seg value={view} onChange={setView} options={[{ value: "map", label: "Team map" }, { value: "scores", label: "Scorecards" }]} />
            {isAdmin(boot) && <Button onClick={() => setAdding(true)}><I.plus /> Add a manager</Button>}
          </>
        }
      />
      {view === "map" ? (
        <div className="org">
          <div className="org-node you">
            <div className="tiny" style={{ opacity: 0.7 }}>Owner</div>
            <div style={{ fontWeight: 650 }}>You</div>
          </div>
          <div className="org-stem" />
          <button className="org-node ceo" onClick={() => setEdit(ceo)}>
            <div className="row">
              <AgentAvatar name={ceo.name} color={ceo.color} size="lg" live={busy(ceo.id).length > 0} />
              <div className="grow">
                <div style={{ fontWeight: 650, fontSize: 16 }}>{ceo.name}</div>
                <div className="small muted">CEO · {modelLabel(boot, ceo)}</div>
              </div>
            </div>
            <div className="small muted mt-8">Plans, delegates and reports back to you.</div>
          </button>
          <div className="org-stem" style={{ height: 0 }} />
          <div className="org-row">
            {managers.map((m) => {
              const w = busy(m.id);
              return (
                <div className="org-col" key={m.id}>
                  <button className="org-node" onClick={() => setEdit(m)}>
                    <div className="row">
                      <AgentAvatar name={m.name} color={m.color} live={w.length > 0} />
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 650 }}>{m.name}</div>
                        <div className="tiny muted ellipsis">{m.title}</div>
                      </div>
                    </div>
                    <div className="row wrap gap-4 mt-8">
                      <Badge>{AREA_LABEL[m.area] ?? m.area}</Badge>
                      <Badge>{m.skills.length} skills</Badge>
                    </div>
                  </button>
                  <div className="org-workers">
                    {w.length ? (
                      w.slice(0, 4).map((j) => (
                        <div key={j.id} className="worker-pill" onClick={() => nav(`/app/work?job=${j.id}`)} style={{ cursor: "pointer" }}>
                          <span className={`dot ${j.status === "running" ? "live" : ""}`} />
                          <span className="ellipsis grow">{j.title}</span>
                        </div>
                      ))
                    ) : (
                      <div className="worker-pill faint">Free</div>
                    )}
                    {w.length > 4 && <div className="tiny muted" style={{ textAlign: "center" }}>+{w.length - 4} more</div>}
                  </div>
                </div>
              );
            })}
          </div>
          {off.length > 0 && <div className="small muted mt-24">Switched off: {off.map((a) => <a key={a.id} href="#" onClick={(e) => (e.preventDefault(), setEdit(a))}>{a.name}</a>)}</div>}
        </div>
      ) : (
        <div className="grid grid-3">
          {(cards.data ?? []).map((c) => (
            <div key={c.agent.id} className="card pad">
              <div className="row">
                <AgentAvatar name={c.agent.name} color={c.agent.color} />
                <div className="grow">
                  <div style={{ fontWeight: 650 }}>{c.agent.name}</div>
                  <div className="tiny muted">{c.agent.kind === "ceo" ? "CEO" : c.agent.title}</div>
                </div>
                <Sparkline values={c.jobs_per_week} />
              </div>
              <div className="grid grid-3 mt-16" style={{ gap: 8 }}>
                <ScoreNum label="Jobs done (7d)" value={c.week.done ?? 0} />
                <ScoreNum label="Asked you" value={c.week.questions ?? 0} />
                <ScoreNum label="AI cost" value={usd(c.week.cost ?? 0)} />
              </div>
              {c.metrics.length > 0 && (
                <div className="mt-16 col gap-6">
                  {c.metrics.map((m: any) => (
                    <div key={m.key} className="row small"><span className="grow muted">{m.label}</span><b>{m.value}{m.unit}</b></div>
                  ))}
                </div>
              )}
              <div className="tiny faint mt-16">Revisions per job: {(c.week.revisions ?? 0).toFixed(1)} · Failed: {c.week.failed ?? 0}</div>
            </div>
          ))}
        </div>
      )}
      {edit && <AgentDrawer agent={edit} onClose={() => setEdit(null)} onSaved={() => { team.reload(); setEdit(null); }} />}
      {adding && <AddManager onClose={() => setAdding(false)} onSaved={() => { team.reload(); setAdding(false); }} />}
    </div>
  );
}

function ScoreNum({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="serif" style={{ fontSize: 26, lineHeight: 1.1 }}>{value}</div>
      <div className="tiny muted">{label}</div>
    </div>
  );
}

function modelLabel(boot: any, a: any) {
  const m = boot?.models?.[a.provider]?.find((x: any) => x.id === a.model);
  return m?.label ?? a.model ?? a.provider;
}

function AgentDrawer({ agent, onClose, onSaved }: { agent: any; onClose: () => void; onSaved: () => void }) {
  const { boot } = useBoot();
  const [f, setF] = useState({ name: agent.name, title: agent.title, instructions: agent.instructions, memory: agent.memory, provider: agent.provider, model: agent.model, effort: agent.effort, active: agent.active, skills: agent.skills as string[] });
  const skills = useData<any[]>("/api/v1/skills");
  const { busy, run } = useAction();
  const admin = isAdmin(boot);
  const save = () => run(async () => { await api.patch(`/api/v1/team/${agent.id}`, f); onSaved(); }, "Saved");
  const models = boot?.models?.[f.provider] ?? [];
  return (
    <Drawer open onClose={onClose} title={<div className="row"><AgentAvatar name={agent.name} color={agent.color} /> {agent.name}</div>}
      footer={<><span className="small muted grow">{agent.kind === "ceo" ? "CEO" : AREA_LABEL[agent.area] ?? agent.area}</span>{admin && <Button variant="primary" disabled={busy} onClick={save}>Save changes</Button>}</>}>
      <div className="col gap-16">
        <div className="grid grid-2">
          <Field label="Name"><input className="input" value={f.name} disabled={!admin} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Title"><input className="input" value={f.title} disabled={!admin} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        </div>
        <Field label="Standing instructions" hint="Anything they should always know or do. Plain words. E.g. 'Never offer discounts over 10%. Sign emails as Maya.'">
          <textarea className="textarea" rows={5} value={f.instructions} disabled={!admin} onChange={(e) => setF({ ...f, instructions: e.target.value })} />
        </Field>
        <div className="grid grid-3">
          <Field label="AI provider">
            <select className="select" value={f.provider} disabled={!admin} onChange={(e) => setF({ ...f, provider: e.target.value, model: boot?.models?.[e.target.value]?.[0]?.id ?? "" })}>
              <option value="anthropic">Claude (Anthropic)</option>
              <option value="openai">ChatGPT (OpenAI)</option>
            </select>
          </Field>
          <Field label="Model">
            <select className="select" value={f.model} disabled={!admin} onChange={(e) => setF({ ...f, model: e.target.value })}>
              {models.map((m: any) => <option key={m.id} value={m.id}>{m.label}</option>)}
              {!models.some((m: any) => m.id === f.model) && f.model && <option value={f.model}>{f.model}</option>}
            </select>
          </Field>
          <Field label="Effort">
            <select className="select" value={f.effort} disabled={!admin} onChange={(e) => setF({ ...f, effort: e.target.value })}>
              <option value="low">Low (cheaper)</option>
              <option value="medium">Medium</option>
              <option value="high">High (thorough)</option>
            </select>
          </Field>
        </div>
        <div className="small muted">{models.find((m: any) => m.id === f.model)?.tier} · ${models.find((m: any) => m.id === f.model)?.input ?? "?"} in / ${models.find((m: any) => m.id === f.model)?.output ?? "?"} out per million tokens. Workers use the same model.</div>
        {agent.kind !== "ceo" && (
          <Field label="Skills">
            <div className="row wrap gap-6">
              {(skills.data ?? []).filter((s) => s.enabled).map((s) => {
                const on = f.skills.includes(s.slug);
                return (
                  <button key={s.slug} className="chip" disabled={!admin} style={on ? { background: "var(--brand)", color: "var(--brand-ink)", borderColor: "transparent" } : undefined} onClick={() => setF({ ...f, skills: on ? f.skills.filter((x) => x !== s.slug) : [...f.skills, s.slug] })}>
                    {s.name}
                  </button>
                );
              })}
            </div>
          </Field>
        )}
        <Field label="Memory" hint="Notes this agent keeps for itself. You can edit or clear them.">
          <textarea className="textarea mono" rows={4} value={f.memory} disabled={!admin} onChange={(e) => setF({ ...f, memory: e.target.value })} />
        </Field>
        {agent.kind === "manager" && (
          <div className="row"><Toggle on={!!f.active} onChange={(v) => setF({ ...f, active: v })} label="Active" /> <span>{f.active ? "Active" : "Switched off"}</span></div>
        )}
      </div>
    </Drawer>
  );
}

function AddManager({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: "", area: "operations", title: "", instructions: "" });
  const { busy, run } = useAction();
  return (
    <Drawer open onClose={onClose} title="Add a manager" footer={<Button variant="primary" disabled={busy || !f.name} onClick={() => run(async () => { await api.post("/api/v1/team", f); onSaved(); }, "Manager added")}>Add</Button>}>
      <div className="col gap-16">
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Nora" /></Field>
        <Field label="Area">
          <select className="select" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}>
            {Object.entries(AREA_LABEL).filter(([k]) => k !== "general").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            <option value="custom">Something else</option>
          </select>
        </Field>
        <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Head of Bookings" /></Field>
        <Field label="What should they look after?"><textarea className="textarea" value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></Field>
      </div>
    </Drawer>
  );
}
