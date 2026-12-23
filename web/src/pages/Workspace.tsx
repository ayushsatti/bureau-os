import { useState } from "react";
import { api } from "../lib/api";
import { useData } from "../lib/hooks";
import { date } from "../lib/format";
import { Badge, Button, Drawer, Empty, Field, Loading, Markdown, PageHead, Seg, useAction, useConfirm } from "../components/ui";
import { I } from "../components/icons";

export function Knowledge() {
  const [q, setQ] = useState("");
  const all = useData<any[]>("/api/v1/knowledge?limit=200", ["record.changed"]);
  const search = useData<any[]>(q.length > 1 ? `/api/v1/knowledge/search?query=${encodeURIComponent(q)}` : null, [], [q]);
  const [open, setOpen] = useState<any | null>(null);
  const rows = q.length > 1 ? search.data : all.data;
  return (
    <div className="page">
      <PageHead title={<>Knowledge</>} sub="What your team should know: prices, policies, FAQs, your voice, how you do things. Every agent reads this before answering." actions={<Button variant="primary" onClick={() => setOpen({})}><I.plus /> Add a note</Button>} />
      <input className="input mb-16" style={{ maxWidth: 420 }} placeholder="Search knowledge" value={q} onChange={(e) => setQ(e.target.value)} />
      {!rows ? <Loading /> : rows.length === 0 ? <div className="card"><Empty title={q ? "Nothing found" : "No notes yet"}>Start with your price list, payment terms and the questions customers ask most.</Empty></div> : (
        <div className="grid grid-3">
          {rows.map((k) => (
            <div key={k.id} className="card pad" style={{ cursor: "pointer" }} onClick={() => setOpen(k)}>
              <div style={{ fontWeight: 650 }}>{k.title}</div>
              <div className="small muted mt-8" style={{ display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{k.snippet ?? k.body}</div>
              <div className="row wrap gap-4 mt-8">{(k.tags ?? []).map((t: string) => <Badge key={t}>{t}</Badge>)}{k.sample && <Badge>sample</Badge>}</div>
            </div>
          ))}
        </div>
      )}
      {open && <KnowledgeDrawer note={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); all.reload(); }} />}
    </div>
  );
}

function KnowledgeDrawer({ note, onClose, onSaved }: { note: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ title: note.title ?? "", body: note.body ?? "", tags: (note.tags ?? []).join(", ") });
  const [preview, setPreview] = useState(!!note.id);
  const { busy, run } = useAction();
  const { confirm, el } = useConfirm();
  const save = () => run(async () => {
    const body = { title: f.title, body: f.body, tags: f.tags.split(",").map((t: string) => t.trim()).filter(Boolean) };
    if (note.id) await api.patch(`/api/v1/knowledge/${note.id}`, body);
    else await api.post("/api/v1/knowledge", body);
    onSaved();
  }, "Saved");
  return (
    <Drawer open onClose={onClose} width={680} title={note.id ? note.title : "New note"} footer={<>{note.id && <Button variant="danger" onClick={async () => { if (await confirm("Delete this note?", true)) await run(async () => { await api.del(`/api/v1/knowledge/${note.id}`); onSaved(); }); }}><I.trash /></Button>}<span className="spacer" />{preview ? <Button onClick={() => setPreview(false)}><I.edit /> Edit</Button> : <Button variant="primary" disabled={busy || !f.title || !f.body} onClick={save}>Save</Button>}</>}>
      {el}
      {preview ? <Markdown text={f.body} /> : (
        <div className="col gap-16">
          <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Note" hint="Markdown works. Be specific: numbers, names, rules."><textarea className="textarea" rows={14} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
          <Field label="Tags" hint="Comma separated"><input className="input" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} /></Field>
        </div>
      )}
    </Drawer>
  );
}

export function Tasks() {
  const [status, setStatus] = useState("open");
  const list = useData<any[]>("/api/v1/tasks?limit=200", ["record.changed"]);
  const members = useData<any>("/api/app/members");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const { run } = useAction();
  const rows = (list.data ?? []).filter((t) => (status === "open" ? t.status !== "done" : t.status === "done"));
  const add = () => title.trim() && run(async () => { await api.post("/api/v1/tasks", { title, due_date: due || null }); setTitle(""); setDue(""); list.reload(); });
  const name = (id: string) => members.data?.members?.find((m: any) => m.id === id)?.name;
  return (
    <div className="page narrow">
      <PageHead title={<>Tasks</>} sub="Things for people to do. (Work for the AI team goes to your CEO.)" actions={<Seg value={status} onChange={setStatus} options={[{ value: "open", label: "To do" }, { value: "done", label: "Done" }]} />} />
      <div className="card pad mb-16 row">
        <input className="input grow" placeholder="Add a task and press Enter" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <input className="input" type="date" style={{ width: 160 }} value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" />
        <Button variant="primary" onClick={add}>Add</Button>
      </div>
      {!list.data ? <Loading /> : rows.length === 0 ? <div className="card"><Empty title={status === "open" ? "All clear" : "Nothing done yet"} /></div> : (
        <div className="card">
          {rows.map((t) => (
            <div key={t.id} className="list-row" style={{ cursor: "default" }}>
              <button className="toggle" style={{ width: 20, height: 20, borderRadius: 6, background: t.status === "done" ? "var(--good)" : "transparent", border: "1.5px solid var(--line-2)" }} aria-label="Done" onClick={() => run(async () => { await api.patch(`/api/v1/tasks/${t.id}`, { status: t.status === "done" ? "todo" : "done" }); list.reload(); })} />
              <div className="grow">
                <div style={t.status === "done" ? { textDecoration: "line-through", color: "var(--muted)" } : undefined}>{t.title}</div>
                <div className="tiny faint">{t.due_date ? `Due ${date(t.due_date)}` : ""}{t.agent_id ? " · added by your team" : ""}{t.assignee_user_id ? ` · ${name(t.assignee_user_id) ?? ""}` : ""}</div>
              </div>
              {t.due_date && t.status !== "done" && t.due_date < new Date().toISOString().slice(0, 10) && <Badge tone="bad">Late</Badge>}
              <Button variant="ghost" size="sm" icon aria-label="Delete" onClick={() => run(async () => { await api.del(`/api/v1/tasks/${t.id}`); list.reload(); })}><I.trash /></Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
