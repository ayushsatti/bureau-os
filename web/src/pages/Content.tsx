import { useMemo, useState } from "react";
import { api } from "../lib/api";
import { useData } from "../lib/hooks";
import { useBoot } from "../lib/store";
import { dateTime } from "../lib/format";
import { Badge, Button, CopyButton, Drawer, Empty, Field, Loading, PageHead, Seg, StatusBadge, useAction, useConfirm } from "../components/ui";
import { I } from "../components/icons";

const PLATFORMS = ["instagram", "linkedin", "x", "tiktok", "youtube", "facebook", "threads", "blog", "newsletter", "email", "other"];

export default function Content() {
  const [view, setView] = useState<"calendar" | "list" | "library">("calendar");
  const list = useData<any[]>("/api/v1/content?limit=200", ["record.changed"]);
  const [open, setOpen] = useState<any | null>(null);
  const [brief, setBrief] = useState(false);
  return (
    <div className="page wide" style={{ maxWidth: 1400 }}>
      <PageHead title={<>Content</>} sub="Your marketing manager plans and writes posts, scripts and emails from your company brief and format guides."
        actions={<><Seg value={view} onChange={setView} options={[{ value: "calendar", label: "Calendar" }, { value: "list", label: "All" }, { value: "library", label: "Library" }]} /><Button onClick={() => setOpen({})}><I.plus /> New</Button><Button variant="primary" onClick={() => setBrief(true)}><I.spark /> Ask for content</Button></>} />
      {view === "library" ? <Library /> : !list.data ? <Loading /> : view === "calendar" ? <Calendar items={list.data} onOpen={setOpen} /> : (
        list.data.length === 0 ? <div className="card"><Empty title="No content yet">Ask your marketing manager for two weeks of posts.</Empty></div> : (
          <div className="card table-wrap">
            <table className="table">
              <thead><tr><th>Title</th><th>Platform</th><th>Status</th><th className="hide-mobile">Planned for</th></tr></thead>
              <tbody>{list.data.map((c) => (
                <tr key={c.id} className="click" onClick={() => setOpen(c)}>
                  <td><b>{c.title || c.body.slice(0, 60)}</b></td><td><Badge>{c.platform} · {c.format}</Badge></td><td><StatusBadge status={c.status} /></td><td className="hide-mobile small muted">{dateTime(c.scheduled_for)}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )
      )}
      {open && <ContentDrawer item={open} onClose={() => setOpen(null)} onSaved={() => { list.reload(); }} />}
      {brief && <ContentBrief onClose={() => setBrief(false)} />}
    </div>
  );
}

function Calendar({ items, onOpen }: { items: any[]; onOpen: (c: any) => void }) {
  const [offset, setOffset] = useState(0);
  const days = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + offset * 7);
    return Array.from({ length: 14 }, (_, i) => new Date(start.getTime() + i * 86400000));
  }, [offset]);
  const today = new Date().toDateString();
  const unplanned = items.filter((c) => !c.scheduled_for && c.status !== "published");
  return (
    <>
      <div className="row mb-16">
        <Button size="sm" icon onClick={() => setOffset(offset - 2)} aria-label="Earlier"><I.back /></Button>
        <Button size="sm" onClick={() => setOffset(0)}>This week</Button>
        <Button size="sm" icon onClick={() => setOffset(offset + 2)} aria-label="Later"><I.arrow /></Button>
        <span className="small muted">{days[0].toLocaleDateString(undefined, { month: "short", day: "numeric" })} – {days[13].toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
      </div>
      <div className="cal">
        {days.map((d) => (
          <div key={d.toISOString()} className={`cal-day ${d.toDateString() === today ? "today" : ""}`}>
            <div className="d">{d.toLocaleDateString(undefined, { weekday: "short", day: "numeric" })}</div>
            {items.filter((c) => c.scheduled_for && new Date(c.scheduled_for).toDateString() === d.toDateString()).map((c) => (
              <div key={c.id} className="cal-item" onClick={() => onOpen(c)}>
                <div className="tiny muted">{c.platform} · {new Date(c.scheduled_for).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</div>
                <div className="ellipsis" style={{ fontWeight: 550 }}>{c.title}</div>
                <StatusBadge status={c.status} />
              </div>
            ))}
          </div>
        ))}
      </div>
      {unplanned.length > 0 && (
        <div className="mt-24">
          <div className="section-title">Ideas and drafts without a date ({unplanned.length})</div>
          <div className="row wrap">{unplanned.map((c) => <button key={c.id} className="chip" onClick={() => onOpen(c)}>{c.title || c.body.slice(0, 40)} <span className="faint">· {c.status}</span></button>)}</div>
        </div>
      )}
    </>
  );
}

function ContentDrawer({ item, onClose, onSaved }: { item: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ platform: item.platform ?? "instagram", format: item.format ?? "post", title: item.title ?? "", body: item.body ?? "", status: ["idea", "draft", "review"].includes(item.status) ? item.status : "draft", scheduled_for: item.scheduled_for ? item.scheduled_for.slice(0, 16) : "" });
  const { busy, run } = useAction();
  const { confirm, el } = useConfirm();
  const save = () => run(async () => {
    const body = { ...f, scheduled_for: f.scheduled_for ? new Date(f.scheduled_for).toISOString() : null };
    if (item.id) await api.patch(`/api/v1/content/${item.id}`, body);
    else await api.post("/api/v1/content", body);
    onSaved();
    onClose();
  }, "Saved");
  return (
    <Drawer open onClose={onClose} width={680} title={item.id ? item.title || "Content" : "New content"}
      footer={<>
        {item.id && <Button variant="danger" onClick={async () => { if (await confirm("Delete this?", true)) await run(async () => { await api.del(`/api/v1/content/${item.id}`); onSaved(); onClose(); }); }}><I.trash /></Button>}
        <CopyButton text={f.body} />
        <span className="spacer" />
        <Button disabled={busy || !f.body} onClick={save}>Save</Button>
        {item.id && !["published"].includes(item.status) && <Button variant="primary" disabled={busy} onClick={() => run(async () => { await api.post(`/api/v1/content/${item.id}/publish`, { scheduled_for: f.scheduled_for ? new Date(f.scheduled_for).toISOString() : undefined }); onSaved(); onClose(); }, f.scheduled_for ? "Scheduled" : "Marked as published")}>{f.scheduled_for ? "Approve & schedule" : "Mark published"}</Button>}
      </>}>
      {el}
      <div className="col gap-16">
        <div className="grid grid-3">
          <Field label="Platform"><select className="select" value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })}>{PLATFORMS.map((p) => <option key={p}>{p}</option>)}</select></Field>
          <Field label="Format"><input className="input" value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })} /></Field>
          <Field label="Status"><select className="select" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="idea">Idea</option><option value="draft">Draft</option><option value="review">Ready for review</option></select></Field>
        </div>
        <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Text"><textarea className="textarea" rows={14} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        <Field label="Planned for" hint="Scheduling sends a content.scheduled webhook, so Zapier, Make or Buffer can post it for you."><input className="input" type="datetime-local" value={f.scheduled_for} onChange={(e) => setF({ ...f, scheduled_for: e.target.value })} /></Field>
      </div>
    </Drawer>
  );
}

function ContentBrief({ onClose }: { onClose: () => void }) {
  const team = useData<any[]>("/api/v1/team");
  const mkt = team.data?.find((a) => a.area === "marketing" && a.active);
  const [f, setF] = useState({ what: "Two weeks of Instagram and LinkedIn posts", about: "", goal: "More enquiries" });
  const { busy, run } = useAction();
  return (
    <Drawer open onClose={onClose} title="Ask for content" footer={<Button variant="primary" disabled={busy || !f.what} onClick={() => run(async () => {
      await api.post("/api/v1/jobs", { title: f.what, brief: `${f.what}.\nAbout: ${f.about || "use the business profile and knowledge base"}.\nGoal: ${f.goal}.\nUse the content creation skill and the library. Save every piece with content_create (status review).`, agent_id: mkt?.id, skill: "content-creation" });
      onClose();
    }, "Your marketing team is on it")}>Start</Button>}>
      <div className="col gap-16">
        {!mkt && <div className="banner">You don't have a marketing manager yet. The CEO will pick someone.</div>}
        <Field label="What do you need?"><input className="input" value={f.what} onChange={(e) => setF({ ...f, what: e.target.value })} /></Field>
        <Field label="What's it about?" hint="A launch, an offer, a story, a result. Real facts beat clever lines."><textarea className="textarea" value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} /></Field>
        <Field label="Goal"><input className="input" value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })} /></Field>
      </div>
    </Drawer>
  );
}

function Library() {
  const { boot } = useBoot();
  const [f, setF] = useState({ query: "", library: "", hook_type: "" });
  const [applied, setApplied] = useState(f);
  const res = useData<any>(`/api/v1/content/library/search?limit=24&annotated_only=true${applied.query ? `&query=${encodeURIComponent(applied.query)}` : ""}${applied.library ? `&library=${applied.library}` : ""}${applied.hook_type ? `&hook_type=${applied.hook_type}` : ""}`, [], [applied]);
  const libs = boot?.library?.by_library ?? [];
  return (
    <div>
      <div className="callout mb-16 small">
        <b>{boot?.library?.total?.toLocaleString() ?? 0} examples</b> across {libs.length} formats and {boot?.library?.playbooks ?? 0} playbooks. Your marketing team studies how they work (the hook, the structure, why it lands) and never copies them.
      </div>
      <div className="row wrap mb-16">
        <input className="input" style={{ maxWidth: 320 }} placeholder="Topic, e.g. pricing, first client, bakery" value={f.query} onChange={(e) => setF({ ...f, query: e.target.value })} onKeyDown={(e) => e.key === "Enter" && setApplied(f)} />
        <select className="select" style={{ maxWidth: 240 }} value={f.library} onChange={(e) => setF({ ...f, library: e.target.value })}><option value="">All formats</option>{libs.map((l) => <option key={l.library} value={l.library}>{l.library} ({l.n})</option>)}</select>
        <select className="select" style={{ maxWidth: 200 }} value={f.hook_type} onChange={(e) => setF({ ...f, hook_type: e.target.value })}><option value="">Any hook</option>{["contrarian", "curiosity_gap", "number_list", "story_open", "bold_claim", "question", "how_to", "confession", "data_stat", "pattern_interrupt", "warning", "before_after", "social_proof", "callout", "humor", "direct_benefit"].map((h) => <option key={h} value={h}>{h.replace(/_/g, " ")}</option>)}</select>
        <Button onClick={() => setApplied(f)}><I.search /> Search</Button>
      </div>
      {!res.data ? <Loading /> : res.data.examples.length === 0 ? <Empty title="No matches" /> : (
        <div className="grid grid-3">
          {res.data.examples.map((e: any) => (
            <div key={e.id} className="card pad col gap-6">
              <div className="row gap-6 wrap"><Badge>{e.library}</Badge>{e.hook_type && <Badge tone="brand">{e.hook_type.replace(/_/g, " ")}</Badge>}</div>
              <div style={{ fontWeight: 600 }}>{e.hook}</div>
              <div className="small" style={{ whiteSpace: "pre-wrap", maxHeight: 140, overflow: "hidden" }}>{e.text}</div>
              {e.why && <div className="small muted"><b>Why it works:</b> {e.why}</div>}
              <div className="tiny faint ellipsis">{e.author ? `${e.author} · ` : ""}{e.source_url && <a href={e.source_url} target="_blank" rel="noreferrer">source</a>}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
