import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, onLive } from "../lib/api";
import { useBoot } from "../lib/store";
import { useData } from "../lib/hooks";
import { ago } from "../lib/format";
import { AgentAvatar, AutoTextarea, Button, Markdown, StatusBadge, useToast } from "../components/ui";
import { QuestionCard, type Question } from "../components/QuestionCard";
import { Critter } from "../components/Critters";
import { I } from "../components/icons";

interface Message {
  id: string;
  role: "user" | "assistant" | "event";
  content: string;
  meta: any;
  author_name?: string;
  created_at: string;
}
interface Thread {
  messages: Message[];
  active_jobs: { id: string; title: string; status: string; agent_name: string; agent_color: string }[];
  live: { kind: string; name: string | null; detail: string; created_at: string; agent: string }[];
}

export const COMMANDS: { cmd: string; args: string; help: string; example: string }[] = [
  { cmd: "/tasks", args: "then one task per line", help: "Queue several jobs; the team runs them side by side", example: "/tasks\nReply to new enquiries\nDraft this week's newsletter" },
  { cmd: "/agent", args: "<name> <task>", help: "Give a task straight to one agent", example: "/agent " },
  { cmd: "/skill", args: "<name> <task>", help: "Run a skill, like cold-email or copywriting", example: "/skill cold-email " },
  { cmd: "/run", args: "<command>", help: "Run a command on this computer and see the output", example: "/run " },
  { cmd: "/rule", args: "<text>", help: "Add a standing rule the whole team follows", example: "/rule " },
  { cmd: "/rules", args: "", help: "List the house rules", example: "/rules" },
  { cmd: "/skills", args: "", help: "List every skill the team knows", example: "/skills" },
  { cmd: "/engine", args: "claude-code | codex | auto", help: "Choose which AI does the work", example: "/engine " },
  { cmd: "/new", args: "", help: "Start a fresh chat", example: "/new" },
  { cmd: "/help", args: "", help: "Show what you can type", example: "/help" },
];

const STARTERS: { title: string; text: string; icon: keyof typeof I }[] = [
  { title: "Plan my week", text: "Look at everything open and tell me the 5 things that matter most this week, then start on the first one.", icon: "calendar" },
  { title: "Find new customers", text: "Use our ICPs to find 10 likely customers and draft a short first message for each.", icon: "clients" },
  { title: "Write this week's posts", text: "Plan and draft 5 posts for this week in our voice.", icon: "content" },
  { title: "Chase what we're owed", text: "Find every unpaid or overdue invoice and draft friendly reminders.", icon: "money" },
];

export default function Home() {
  const { boot } = useBoot();
  const [params, setParams] = useSearchParams();
  const convId = params.get("c");
  const nav = useNavigate();
  const toast = useToast();
  const team = useData<any[]>("/api/v1/team", ["team.changed"]);
  const ceo = team.data?.find((a) => a.kind === "ceo");
  const [thread, setThread] = useState<Thread | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [pick, setPick] = useState(0);
  const bottom = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const questions = useData<Question[]>("/api/v1/questions?status=open", ["question.created", "question.answered"]);
  const queue = useData<any[]>("/api/v1/jobs?status=queued,running,waiting,blocked&top_level=true&limit=12", ["job.updated", "job.created"]);
  const engines = boot?.app.engines_ready ?? {};
  const engineOn = Object.values(engines).some(Boolean) || !!boot?.keys.length || !!boot?.app.platform_keys.anthropic || !!boot?.app.platform_keys.openai;

  const loadThread = async (id: string) => setThread(await api.get(`/api/app/conversations/${id}/messages`));
  useEffect(() => {
    if (!convId) return setThread(null);
    void loadThread(convId);
    const off = onLive((type, data) => {
      if ((type === "message.created" && data.conversation_id === convId) || type === "job.updated" || type === "job.step" || type === "question.answered") void loadThread(convId);
    });
    const t = setInterval(() => thread?.active_jobs.length && loadThread(convId), 3000);
    return () => {
      off();
      clearInterval(t);
    };
  }, [convId, !!thread?.active_jobs.length]);
  useEffect(() => bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }), [thread?.messages.length, thread?.live.length]);
  useEffect(() => box.current?.focus(), [convId]);

  const slash = text.startsWith("/") && !text.includes("\n") && !text.includes(" ");
  const matches = slash ? COMMANDS.filter((c) => c.cmd.startsWith(text.toLowerCase())) : [];
  useEffect(() => setPick(0), [text]);

  const send = async (t = text) => {
    const msg = t.trim();
    if (!msg || sending) return;
    if (msg === "/new") {
      setText("");
      return setParams({});
    }
    setSending(true);
    try {
      const r = await api.post<{ conversationId: string }>("/api/app/chat", { text: msg, conversation_id: convId ?? undefined });
      setText("");
      if (r.conversationId !== convId) setParams({ c: r.conversationId });
      else void loadThread(r.conversationId);
    } catch (e: any) {
      toast(e.message, "bad");
    } finally {
      setSending(false);
    }
  };
  const choose = (c: (typeof COMMANDS)[number]) => {
    setText(c.example);
    setTimeout(() => box.current?.focus(), 0);
  };

  const qById = useMemo(() => new Map((questions.data ?? []).map((q) => [q.id, q])), [questions.data]);
  const working = (thread?.active_jobs ?? []).length > 0;
  const firstName = boot?.user.name.split(" ")[0];

  return (
    <div className="console">
      <div className="chat">
        <div className="chat-scroll">
          {!engineOn && (
            <div className="banner mb-16">
              <I.bolt /> Connect Claude Code, Codex or an API key so the team can work.
              <span className="spacer" />
              <Button size="sm" onClick={() => nav("/app/settings/ai")}>Connect</Button>
            </div>
          )}
          {!thread ? (
            <div className="hello">
              <div className="row gap-16" style={{ alignItems: "flex-end" }}>
                <Critter kind="stampy" size={86} />
                <div>
                  <div className="mono-label">{boot?.workspace?.brand?.app_name || boot?.workspace?.name} · {ceo ? `${ceo.name} and the team are ready` : "setting up"}</div>
                  <h1 className="page-title" style={{ fontSize: 40 }}>
                    What should we <em>get done</em>{firstName ? `, ${firstName}` : ""}?
                  </h1>
                </div>
              </div>
              <p className="muted" style={{ maxWidth: 600 }}>
                Ask in plain words and {ceo?.name ?? "your CEO"} plans it, hands it to the right agents and reports back here. Type <span className="kbd">/</span> for commands: queue tasks, run a skill, run a command, add a rule.
              </p>
              <div className="grid grid-2 mt-16" style={{ gap: 10, maxWidth: 760 }}>
                {STARTERS.map((s) => {
                  const Icon = I[s.icon];
                  return (
                    <button key={s.title} className="starter" onClick={() => send(s.text)}>
                      <Icon />
                      <span><b>{s.title}</b><span className="small muted">{s.text}</span></span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              {thread.messages.map((m) => <MessageView key={m.id} m={m} ceo={ceo} qById={qById} reloadQuestions={questions.reload} />)}
              {working && <LiveActivity thread={thread} />}
              <div ref={bottom} />
            </>
          )}
        </div>
        <div className="composer-wrap">
          {matches.length > 0 && (
            <div className="slash-menu" role="listbox" aria-label="Commands">
              {matches.map((c, i) => (
                <button key={c.cmd} role="option" aria-selected={i === pick} className={i === pick ? "on" : ""} onMouseEnter={() => setPick(i)} onClick={() => choose(c)}>
                  <span className="mono">{c.cmd}</span>
                  <span className="faint mono tiny">{c.args}</span>
                  <span className="spacer" />
                  <span className="small muted">{c.help}</span>
                </button>
              ))}
            </div>
          )}
          <div className="composer">
            <span className="prompt-mark mono" aria-hidden="true">›</span>
            <AutoTextarea
              inputRef={box}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Message ${ceo?.name ?? "your CEO"}, or type / for commands`}
              onKeyDown={(e) => {
                if (matches.length) {
                  if (e.key === "ArrowDown") { e.preventDefault(); return setPick((pick + 1) % matches.length); }
                  if (e.key === "ArrowUp") { e.preventDefault(); return setPick((pick - 1 + matches.length) % matches.length); }
                  if (e.key === "Tab" || (e.key === "Enter" && !COMMANDS.some((c) => c.cmd === text.trim()))) { e.preventDefault(); return choose(matches[pick]); }
                }
                if (e.key === "Enter" && !e.shiftKey && !(text.startsWith("/tasks") || text.startsWith("/queue"))) { e.preventDefault(); void send(); }
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send(); }
              }}
              aria-label="Message"
            />
            <Button variant="primary" icon disabled={!text.trim() || sending} onClick={() => send()} aria-label="Send">
              <I.send />
            </Button>
          </div>
          <div className="composer-hint tiny faint mono">{text.startsWith("/tasks") ? "One task per line · Ctrl+Enter to queue them" : "Enter to send · Shift+Enter for a new line · / for commands"}</div>
        </div>
      </div>

      <aside className="side-panel hide-mobile">
        <div className="section-title">Waiting on you {questions.data?.length ? `(${questions.data.length})` : ""}</div>
        {questions.data?.length ? (
          <div className="col">
            {questions.data.slice(0, 3).map((q) => <QuestionCard key={q.id} q={q} compact onDone={questions.reload} />)}
            {questions.data.length > 3 && <Link className="small" to="/app/questions">See all {questions.data.length}</Link>}
          </div>
        ) : (
          <div className="small muted">Nothing. The team is handling it.</div>
        )}

        <div className="section-title mt-24">Queue</div>
        {queue.data?.length ? (
          <div className="card">
            {queue.data.map((j) => (
              <Link key={j.id} to={`/app/work?job=${j.id}`} className="list-row" style={{ textDecoration: "none" }}>
                <AgentAvatar name={j.agent_name} color={j.agent_color} size="sm" live={j.status === "running"} />
                <div className="grow">
                  <div className="small ellipsis" style={{ fontWeight: 550 }}>{j.title}</div>
                  <div className="tiny faint">{j.agent_name} · {ago(j.updated_at)}</div>
                </div>
                <StatusBadge status={j.status} />
              </Link>
            ))}
          </div>
        ) : (
          <div className="small muted">Nothing running. Queue several jobs at once with <span className="mono">/tasks</span>.</div>
        )}

        <div className="section-title mt-24">Commands</div>
        <div className="col gap-4">
          {COMMANDS.slice(0, 6).map((c) => (
            <button key={c.cmd} className="cmd-chip" onClick={() => choose(c)}>
              <span className="mono">{c.cmd}</span> <span className="tiny muted">{c.help}</span>
            </button>
          ))}
        </div>
      </aside>
    </div>
  );
}

function LiveActivity({ thread }: { thread: Thread }) {
  return (
    <div className="live">
      <div className="live-head">
        <span className="spinner" />
        <span className="small">{thread.active_jobs.map((j) => j.agent_name).filter((v, i, a) => a.indexOf(v) === i).join(", ")} working</span>
        <span className="spacer" />
        <Link to="/app/work" className="tiny">open the work</Link>
      </div>
      {thread.live.length > 0 && (
        <div className="live-lines mono">
          {thread.live.map((s, i) => (
            <div key={i} className={`live-line ${s.kind}`}>
              <span className="faint">{s.agent.padEnd(6, " ").slice(0, 8)}</span>
              <span className="glyph">{s.kind === "tool" ? "›" : s.kind === "result" ? "✓" : s.kind === "error" ? "✕" : s.kind === "delegate" ? "⇢" : "·"}</span>
              <span className="ellipsis">{s.kind === "tool" ? `${s.name ?? "tool"} ${short(s.detail)}` : short(s.detail || s.name || s.kind)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
const short = (s: string) => (s || "").replace(/\s+/g, " ").slice(0, 140);

function MessageView({ m, ceo, qById, reloadQuestions }: { m: Message; ceo: any; qById: Map<string, Question>; reloadQuestions: () => void }) {
  if (m.role === "user")
    return (
      <div className="msg user">
        <div className={`bubble ${m.meta?.command ? "mono" : ""}`}>{m.content}</div>
      </div>
    );
  if (m.role === "assistant") {
    const system = !!m.meta?.system;
    return (
      <div className={`msg assistant ${system ? "system" : ""}`}>
        {system ? <span className="sys-mark" aria-hidden="true">B</span> : <AgentAvatar name={ceo?.name ?? "CEO"} color={ceo?.color} />}
        <div className={`bubble ${m.meta?.kind === "command_output" ? "term-out" : ""}`}>
          <div className="who">{system ? "Bureau" : ceo?.name ?? "CEO"} · {ago(m.created_at)}</div>
          <Markdown text={m.content} />
          {(m.meta?.documents ?? []).length > 0 && (
            <div className="row wrap mt-8">
              {m.meta.documents.map((d: any) => (
                <Link key={d.id} to={`/app/reports/${d.id}`} className="btn sm">
                  <I.report /> {d.title}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
  if (m.meta?.kind === "question") {
    const q = qById.get(m.meta.question_id);
    if (q) return <div style={{ margin: "0 0 18px 44px" }}><QuestionCard q={q} onDone={reloadQuestions} /></div>;
  }
  const icon = m.meta?.kind === "delegated" ? "⇢" : m.meta?.kind === "finished" ? "✓" : m.meta?.kind === "error" || m.meta?.kind === "blocked" ? "✕" : "·";
  return (
    <div className={`event-line mono ${m.meta?.kind ?? ""}`}>
      <span className="glyph">{icon}</span>
      <span>{m.content}</span>
      {m.meta?.job_id && <Link to={`/app/work?job=${m.meta.job_id}`} className="tiny">details</Link>}
      {m.meta?.kind === "blocked" && /AI|engine|API key/.test(m.content) && <Link to="/app/settings/ai" className="tiny">connect</Link>}
    </div>
  );
}
