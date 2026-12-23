import { useState } from "react";
import { api } from "../lib/api";
import { useData } from "../lib/hooks";
import { useBoot, isAdmin } from "../lib/store";
import { dateTime, num, usd } from "../lib/format";
import { Badge, Button, Drawer, Empty, Field, Loading, Markdown, PageHead, Seg, Toggle, useAction } from "../components/ui";
import { BarChart, Donut } from "../components/charts";
import { I } from "../components/icons";

const AREA: Record<string, string> = { support: "Clients", sales: "Sales", money: "Money", marketing: "Marketing", operations: "Operations", general: "Leadership" };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function Skills() {
  const { boot } = useBoot();
  const [tab, setTab] = useState<"skills" | "routines">("skills");
  const skills = useData<any[]>("/api/v1/skills");
  const routines = useData<any[]>("/api/v1/schedules", ["record.changed"]);
  const team = useData<any[]>("/api/v1/team");
  const [open, setOpen] = useState<any | null>(null);
  const [newRoutine, setNewRoutine] = useState<any | null>(null);
  const { run } = useAction();
  const admin = isAdmin(boot);
  const groups = new Map<string, any[]>();
  for (const s of skills.data ?? []) groups.set(s.area, [...(groups.get(s.area) ?? []), s]);
  return (
    <div className="page">
      <PageHead title={<>Skills <em>&amp; routines</em></>} sub="Skills are how your team does a kind of work, written in plain words you can edit. Routines are work that runs on a schedule, so things get done while you're away."
        actions={<><Seg value={tab} onChange={setTab} options={[{ value: "skills", label: "Skills" }, { value: "routines", label: "Routines" }]} />{admin && (tab === "skills" ? <Button variant="primary" onClick={() => setOpen({ new: true })}><I.plus /> Write a skill</Button> : <Button variant="primary" onClick={() => setNewRoutine({})}><I.plus /> Add a routine</Button>)}</>} />
      {tab === "skills" ? (!skills.data ? <Loading /> : (
        <div className="col gap-24">
          {[...groups.entries()].map(([area, list]) => (
            <div key={area}>
              <div className="section-title">{AREA[area] ?? area}</div>
              <div className="grid grid-3">
                {list.map((s) => (
                  <div key={s.slug} className="card pad" style={{ cursor: "pointer", opacity: s.enabled ? 1 : 0.55 }} onClick={() => setOpen(s)}>
                    <div className="row"><b className="grow">{s.name}</b>{s.slug === "content-creation" ? <Badge tone="brand">Library</Badge> : s.source ? <Badge tone="brand">Open source</Badge> : s.customized ? <Badge tone="info">Edited</Badge> : s.builtin ? <Badge>Built in</Badge> : <Badge tone="good">Yours</Badge>}</div>
                    <div className="small muted mt-8">{s.summary}</div>
                    {s.source && <div className="tiny faint mt-8 mono">{s.license} · <a href={s.source_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{s.source}</a></div>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )) : (!routines.data ? <Loading /> : routines.data.length === 0 ? <div className="card"><Empty title="No routines yet">Add one, like "Chase deposits every weekday at 10".</Empty></div> : (
        <div className="card">
          {routines.data.map((r) => (
            <div key={r.id} className="list-row" style={{ cursor: "default" }}>
              <Toggle on={r.active} label="Active" onChange={(v) => admin && run(async () => { await api.patch(`/api/v1/schedules/${r.id}`, { active: v }); routines.reload(); })} />
              <div className="grow">
                <div style={{ fontWeight: 600 }}>{r.title}</div>
                <div className="tiny muted">{r.agent_name} · {r.cadence === "weekly" ? `Every ${DAYS[r.weekday ?? 1]}` : r.cadence === "weekdays" ? "Every weekday" : "Every day"} at {String(r.hour).padStart(2, "0")}:00 · next {dateTime(r.next_run_at)}</div>
              </div>
              {admin && <Button size="sm" variant="ghost" icon aria-label="Delete" onClick={() => run(async () => { await api.del(`/api/v1/schedules/${r.id}`); routines.reload(); })}><I.trash /></Button>}
            </div>
          ))}
        </div>
      ))}
      {open && <SkillDrawer skill={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); skills.reload(); }} />}
      {newRoutine && (
        <RoutineDrawer team={team.data ?? []} skills={skills.data ?? []} onClose={() => setNewRoutine(null)} onSaved={() => { setNewRoutine(null); routines.reload(); }} />
      )}
    </div>
  );
}

function SkillDrawer({ skill, onClose, onSaved }: { skill: any; onClose: () => void; onSaved: () => void }) {
  const { boot } = useBoot();
  const [f, setF] = useState({ name: skill.name ?? "", summary: skill.summary ?? "", instructions: skill.instructions ?? "", area: skill.area ?? "general", enabled: skill.enabled ?? true });
  const [editing, setEditing] = useState(!!skill.new);
  const { busy, run } = useAction();
  const admin = isAdmin(boot);
  const isLibrary = skill.slug === "content-creation";
  const save = () => run(async () => {
    if (skill.new) await api.post("/api/v1/skills", f);
    else await api.patch(`/api/v1/skills/${skill.slug}`, f);
    onSaved();
  }, "Saved");
  return (
    <Drawer open onClose={onClose} width={720} title={skill.new ? "Write a skill" : skill.name}
      footer={admin && <>{!skill.new && <div className="row"><Toggle on={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} label="Enabled" /> <span className="small">{f.enabled ? "On" : "Off"}</span></div>}<span className="spacer" />{editing || !skill.new ? (editing ? <Button variant="primary" disabled={busy || !f.name || !f.instructions} onClick={save}>Save</Button> : <><Button onClick={() => setEditing(true)} disabled={isLibrary}><I.edit /> Edit</Button><Button variant="primary" disabled={busy} onClick={save}>Save</Button></>) : null}</>}>
      {editing ? (
        <div className="col gap-16">
          <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} disabled={!skill.new} /></Field>
          <Field label="Area"><select className="select" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}>{Object.entries(AREA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="One-line summary"><input className="input" value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} /></Field>
          <Field label="How to do it" hint="Write it like you'd brief a new hire: the goal, the steps, the rules, what good looks like."><textarea className="textarea" rows={16} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></Field>
        </div>
      ) : (
        <div className="col gap-16">
          <p className="muted" style={{ margin: 0 }}>{f.summary}</p>
          {isLibrary ? (
            <div className="callout small">This skill is your content creation playbook with its library of {boot?.library?.total?.toLocaleString() ?? 0} examples and {boot?.library?.playbooks ?? 0} playbooks. Agents read the playbooks and search the library with tools while they write. Browse it in Content → Library.</div>
          ) : (
            <div className="card pad"><Markdown text={f.instructions} /></div>
          )}
        </div>
      )}
    </Drawer>
  );
}

function RoutineDrawer({ team, skills, onClose, onSaved }: { team: any[]; skills: any[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ agent_id: team.find((a) => a.kind === "ceo")?.id ?? "", title: "", brief: "", skill: "", cadence: "weekdays", hour: 9, weekday: 1 });
  const { busy, run } = useAction();
  return (
    <Drawer open onClose={onClose} title="Add a routine" footer={<Button variant="primary" disabled={busy || !f.title || !f.brief || !f.agent_id} onClick={() => run(async () => { await api.post("/api/v1/schedules", { ...f, skill: f.skill || null, weekday: f.cadence === "weekly" ? f.weekday : null }); onSaved(); }, "Routine added")}>Add routine</Button>}>
      <div className="col gap-16">
        <Field label="What should happen?"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Chase unpaid deposits" /></Field>
        <Field label="Brief"><textarea className="textarea" value={f.brief} onChange={(e) => setF({ ...f, brief: e.target.value })} /></Field>
        <div className="grid grid-2">
          <Field label="Who"><select className="select" value={f.agent_id} onChange={(e) => setF({ ...f, agent_id: e.target.value })}>{team.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name} ({a.kind === "ceo" ? "CEO" : a.title})</option>)}</select></Field>
          <Field label="Skill"><select className="select" value={f.skill} onChange={(e) => setF({ ...f, skill: e.target.value })}><option value="">None</option>{skills.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select></Field>
        </div>
        <div className="grid grid-3">
          <Field label="How often"><select className="select" value={f.cadence} onChange={(e) => setF({ ...f, cadence: e.target.value })}><option value="daily">Every day</option><option value="weekdays">Weekdays</option><option value="weekly">Weekly</option></select></Field>
          {f.cadence === "weekly" && <Field label="Day"><select className="select" value={f.weekday} onChange={(e) => setF({ ...f, weekday: Number(e.target.value) })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></Field>}
          <Field label="Time"><select className="select" value={f.hour} onChange={(e) => setF({ ...f, hour: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}</select></Field>
        </div>
      </div>
    </Drawer>
  );
}

export function Usage() {
  const { boot, reload } = useBoot();
  const [days, setDays] = useState("30");
  const u = useData<any>(`/api/app/usage?days=${days}`, ["usage"], [days]);
  const [budget, setBudget] = useState<string>(String(boot?.workspace?.settings?.monthly_budget_usd ?? ""));
  const { busy, run } = useAction();
  const d = u.data;
  const pct = d?.budget ? Math.min(100, (d.month_spend / d.budget) * 100) : 0;
  return (
    <div className="page">
      <PageHead title={<>Usage <em>&amp; budget</em></>} sub="What the team's AI work costs, by person and model, with a monthly cap so there are no surprises. Costs are estimates from token counts; your provider's bill is the final word." actions={<Seg value={days} onChange={setDays} options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} />} />
      {!d ? <Loading /> : (
        <>
          <div className="grid grid-4">
            <div className="card stat"><div className="label">This month</div><div className="value">{usd(d.month_spend)}</div>{d.budget && <><div className="progress mt-8"><i style={{ width: `${pct}%`, background: pct > 90 ? "var(--bad)" : undefined }} /></div><div className="tiny muted mt-8">{Math.round(pct)}% of {usd(d.budget)}</div></>}</div>
            <div className="card stat"><div className="label">Today</div><div className="value">{usd(d.today?.cost ?? 0)}</div><div className="delta muted">{d.today?.jobs ?? 0} jobs · {num(d.today?.tokens ?? 0)} tokens</div></div>
            <div className="card stat"><div className="label">Jobs ({days}d)</div><div className="value">{d.by_agent.reduce((s: number, a: any) => s + a.jobs, 0)}</div></div>
            <div className="card stat"><div className="label">Tokens ({days}d)</div><div className="value">{num(d.by_day.reduce((s: number, x: any) => s + x.input + x.output, 0))}</div></div>
          </div>
          <div className="grid grid-2 mt-16">
            <div className="card pad">
              <div className="section-title">Cost per day</div>
              {d.by_day.length ? <BarChart labels={d.by_day.map((x: any) => x.day.slice(5))} series={[{ name: "Cost", values: d.by_day.map((x: any) => Math.round(x.cost * 100) / 100) }]} format={(v) => `$${v}`} /> : <Empty title="No usage yet" />}
            </div>
            <div className="card pad">
              <div className="section-title">By model</div>
              {d.by_model.length ? <Donut labels={d.by_model.map((m: any) => m.model)} values={d.by_model.map((m: any) => Math.round(m.cost * 100) / 100)} format={(v) => `$${v.toFixed(2)}`} /> : <Empty title="No usage yet" />}
            </div>
          </div>
          <div className="card mt-16 table-wrap">
            <table className="table">
              <thead><tr><th>Who</th><th>Jobs</th><th>Tokens in / out</th><th>Cost</th></tr></thead>
              <tbody>{d.by_agent.map((a: any) => <tr key={a.id}><td>{a.name}</td><td>{a.jobs}</td><td className="small muted">{num(a.input)} / {num(a.output)}</td><td><b>{usd(a.cost)}</b></td></tr>)}</tbody>
            </table>
            {!d.by_agent.length && <Empty title="Nothing yet" />}
          </div>
          {isAdmin(boot) && (
            <div className="card pad mt-16 row wrap">
              <div className="grow"><b>Monthly budget</b><div className="small muted">When the team reaches it, work pauses until next month or until you raise it.</div></div>
              <span>$</span><input className="input" style={{ width: 120 }} type="number" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="No limit" />
              <Button variant="primary" disabled={busy} onClick={() => run(async () => { await api.patch("/api/app/workspace", { settings: { monthly_budget_usd: budget ? Number(budget) : null } }); await reload(); u.reload(); }, "Budget saved")}>Save</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
