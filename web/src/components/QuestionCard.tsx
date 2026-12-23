import { useState } from "react";
import { api } from "../lib/api";
import { ago } from "../lib/format";
import { AgentAvatar, Button, Markdown, useAction } from "./ui";

export interface Question {
  id: string;
  kind: "choice" | "approval";
  title: string;
  body: string;
  options: { id: string; label: string; style?: string }[];
  status: string;
  answer: string | null;
  agent_name?: string;
  agent_color?: string;
  action?: { op: string; input: any } | null;
  created_at: string;
}

export function QuestionCard({ q, onDone, compact }: { q: Question; onDone?: () => void; compact?: boolean }) {
  const { busy, run } = useAction();
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const answered = q.status !== "open";
  const ans = (() => {
    try {
      return q.answer ? JSON.parse(q.answer) : null;
    } catch {
      return null;
    }
  })();
  const answer = (option?: string) =>
    run(async () => {
      await api.post(`/api/v1/questions/${q.id}/answer`, { option, text: note || undefined });
      onDone?.();
    }, q.kind === "approval" ? (option === "approve" ? "Approved. It's running now." : "Declined.") : "Thanks. The team is back at work.");

  return (
    <div className={`card qcard ${q.kind === "approval" ? "approval" : ""}`}>
      <div className="row top">
        <AgentAvatar name={q.agent_name ?? "Team"} color={q.agent_color} size="sm" />
        <div className="grow">
          <div className="small muted">
            {q.agent_name ?? "Your team"} · {q.kind === "approval" ? "needs your OK" : "has a question"} · {ago(q.created_at)}
          </div>
          <div style={{ fontWeight: 650, fontSize: 15.5, marginTop: 2 }}>{q.title}</div>
          {q.body && !compact && (
            <div className="mt-8" style={{ maxHeight: 260, overflow: "auto" }}>
              {q.kind === "approval" ? <pre className="small" style={{ whiteSpace: "pre-wrap", fontFamily: "var(--sans)", margin: 0, background: "var(--surface-2)", padding: 12, borderRadius: 10 }}>{q.body}</pre> : <Markdown text={q.body} />}
            </div>
          )}
          {answered ? (
            <div className="mt-8 small">
              <span className="badge good">Answered</span> <b>{ans?.label}</b>
              {ans?.result?.error && <div className="err mt-8">It didn't run: {ans.result.error}</div>}
              {ans?.result?.email?.status === "not_sent" && <div className="err mt-8">{ans.result.email.error}</div>}
            </div>
          ) : (
            <>
              <div className="opts">
                {q.options.map((o) => (
                  <Button key={o.id} variant={o.style === "primary" || (q.kind !== "approval" && false) ? "primary" : undefined} disabled={busy} onClick={() => answer(o.id)}>
                    {o.label}
                  </Button>
                ))}
                {q.kind !== "approval" && (
                  <Button variant="ghost" onClick={() => setShowNote((v) => !v)}>
                    Something else…
                  </Button>
                )}
              </div>
              {showNote && (
                <div className="row mt-8">
                  <input className="input" placeholder="Write your answer" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && note && answer()} />
                  <Button variant="primary" disabled={!note || busy} onClick={() => answer()}>
                    Send
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
