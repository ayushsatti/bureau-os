import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { AgentAvatar, Badge } from "../components/ui";
import { I } from "../components/icons";
import { BarChart } from "../components/charts";
import { Critter, HeroStamp } from "../components/Critters";

const FEATURES: { icon: keyof typeof I; title: string; text: string }[] = [
  { icon: "team", title: "A whole team, not a chatbot", text: "A CEO you talk to, managers for each part of the business, and workers they start, check and send back until the work is right." },
  { icon: "question", title: "You only make the decisions", text: "Emails, invoices, posts and deletions wait for your tap. Questions arrive as cards with clear options, on your phone." },
  { icon: "clients", title: "Your clients and pipeline", text: "Leads from your website and inbox land in a built-in CRM. Deals move through the pipeline while you sleep." },
  { icon: "money", title: "Get paid on time", text: "Invoices and quotes with client links, deposits chased politely, overdue balances followed up, a money summary every Monday." },
  { icon: "content", title: "Content that sounds like you", text: "Use your company brief to draft posts, video scripts, emails and ads." },
  { icon: "report", title: "Answers you can see", text: "Results come back as numbers, charts and checklists on a page, written by the manager who did the work." },
  { icon: "spark", title: "Skills you can edit", text: "Every skill is written in plain words. Change how your team works, or teach it something new, in a minute." },
  { icon: "clock", title: "Routines that run themselves", text: "Morning inbox replies, daily deposit chasing, Monday plans. Set it once and it happens on time, every time." },
  { icon: "code", title: "Open to every AI agent", text: "A built-in MCP server, REST API and webhooks. Claude, ChatGPT, Cursor, Zapier or your own code can read and run the OS." },
];

const COMPARE: [string, string, string][] = [
  ["Where it runs", "On a server: works with every device closed", "On your laptop: it has to stay on and open"],
  ["AI models", "Claude or ChatGPT, chosen per agent", "One vendor's consumer plan"],
  ["Your business data", "Built-in CRM, invoices, inbox, content, knowledge", "Chats and pages"],
  ["Phone", "Install from the browser in one tap", "Separate app plus a VPN on both devices"],
  ["Team members", "Owner, admins, members, viewers", "One person"],
  ["Other AI agents", "MCP server, REST API, webhooks", "Closed"],
  ["Spending control", "Monthly cap, cost per agent and model", "Watch your plan's limits"],
];

const FAQ: [string, string][] = [
  ["Do I need to be technical?", "No. You describe your business in plain words, then talk to your CEO the way you'd brief a person. Everything else has buttons."],
  ["Which AI does it use?", "Claude (Anthropic) or ChatGPT (OpenAI) through your own API key, or the models included in your plan. Each agent can use a different model, and you can switch any time."],
  ["Will it send things without asking?", "Not unless you say so. Sending emails or invoices, publishing posts and deleting records all wait for your approval by default. You can make any of them automatic."],
  ["Can I sign in with Claude or ChatGPT?", "Yes, where the server has those sign-ins switched on, along with Google and email. Signing in is just your login: model usage runs on the API key you connect."],
  ["Is my data private?", "Your records live in your own workspace. Text goes to the AI provider you choose only when your team works on it, under your API key. Nothing is shared with other customers."],
  ["Can my other tools use it?", "Yes. Connect Claude Desktop, ChatGPT, Cursor or any MCP client with an API key, or use the REST API and webhooks with Zapier, Make and n8n."],
];

export default function Landing() {
  const [plans, setPlans] = useState<any>(null);
  const [me, setMe] = useState<any>(undefined);
  useEffect(() => {
    api.get("/api/billing/plans").then(setPlans).catch(() => {});
    api.get("/auth/me").then((r) => setMe(r.user)).catch(() => setMe(null));
  }, []);
  return (
    <div className="site">
      <nav className="site-nav">
        <Link to="/" className="row" style={{ textDecoration: "none" }}><span className="monogram">B</span><b style={{ fontSize: 17 }}>Bureau</b></Link>
        <span className="spacer" />
        <a href="#how" className="hide-mobile">How it works</a>
        <a href="#inside" className="hide-mobile">What's inside</a>
        <a href="#agents" className="hide-mobile">For AI agents</a>
        <a href="#pricing" className="hide-mobile">Pricing</a>
        {me ? <Link to="/app" className="btn primary">Open your OS</Link> : <><Link to="/login">Sign in</Link><Link to="/signup" className="btn primary">Start free</Link></>}
      </nav>

      <section className="hero">
        <div>
          <div className="kicker">The operating system for small business</div>
          <h1>The back office that <em>runs itself.</em></h1>
          <p>A CEO, managers and workers made of AI, working inside your own clients, invoices, inbox and content calendar. You make the calls. They do the rest, even with your laptop closed.</p>
          <div className="row wrap">
            <Link to="/signup" className="btn primary lg">Build your OS in 3 minutes <I.arrow /></Link>
            <a href="#how" className="btn lg">See how it works</a>
          </div>
          <div className="row small muted mt-16 wrap" style={{ gap: 16 }}>
            <span className="row gap-6"><I.check style={{ width: 16, color: "var(--good)" }} /> Claude or ChatGPT</span>
            <span className="row gap-6"><I.check style={{ width: 16, color: "var(--good)" }} /> Nothing sent without your OK</span>
            <span className="row gap-6"><I.check style={{ width: 16, color: "var(--good)" }} /> {plans?.trial_days ?? 14}-day free trial</span>
          </div>
        </div>
        <div className="stage-art slide-in">
          <HeroMock />
          <Critter kind="stampy" size={92} className="peek" style={{ top: -58, right: 26 }} />
          <Critter kind="clip" size={118} motion="wobble" className="peek" style={{ bottom: -40, left: -34 }} />
          <Critter kind="blot" size={64} className="peek hide-mobile" style={{ bottom: 40, right: -40 }} />
        </div>
      </section>

      <section className="band" id="how">
        <div className="kicker">How it works</div>
        <h2>Three minutes from sign-up to a team that's working.</h2>
        <div className="grid grid-3 mt-24">
          {[
            ["1", "Connect the brains", "Add a Claude or ChatGPT key, or use the models in your plan. Set a monthly cap."],
            ["2", "Describe your business", "What you sell, who buys, what eats your week. Plain words."],
            ["3", "Meet your team", "Your OS designs a CEO and managers for your business, names your app and starts on the first job."],
          ].map(([n, t, d]) => (
            <div key={n} className="card feature">
              <span className="serif" style={{ fontSize: 44, lineHeight: 1 }}>{n}</span>
              <h3>{t}</h3>
              <p>{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="band" id="inside">
        <div className="kicker">What's inside</div>
        <h2>Everything a small business runs on, with a team that works it.</h2>
        <div className="grid grid-3 mt-24">
          {FEATURES.map((f) => {
            const Icon = I[f.icon];
            return (
              <div key={f.title} className="card feature">
                <span className="monogram" style={{ width: 38, height: 38, background: "var(--brand-soft)", color: "var(--brand)" }}><Icon style={{ width: 20 }} /></span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="band" id="agents">
        <div className="grid grid-2" style={{ alignItems: "center", gap: 40 }}>
          <div>
            <div className="kicker">Built for AI agents too</div>
            <h2>Every screen is also a tool.</h2>
            <p className="muted" style={{ fontSize: 16 }}>One definition powers the app, the REST API, the MCP server and the built-in agents, so any agent understands the OS the same way your team does. Point Claude, ChatGPT or Cursor at it and they can look up a client, draft an invoice or give your team work, all under the same approval rules.</p>
          </div>
          <div className="card" style={{ padding: 20, fontFamily: "var(--mono)", fontSize: 12.5, lineHeight: 1.7, background: "var(--ink)", color: "var(--paper)", borderColor: "transparent" }}>
            <div style={{ opacity: 0.6 }}># any MCP client</div>
            <div>POST /mcp  tools/call</div>
            <div>{"{"} "name": "jobs_create",</div>
            <div>&nbsp;&nbsp;"arguments": {"{"} "title": "Chase this week's deposits" {"}"} {"}"}</div>
            <div style={{ opacity: 0.6, marginTop: 10 }}># the CEO plans it, Money takes it,</div>
            <div style={{ opacity: 0.6 }}># reminders wait for the owner's tap</div>
            <div style={{ marginTop: 10, color: "#9fd8b5" }}>→ {"{"} "status": "queued", "id": "job_8f2k…" {"}"}</div>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="kicker">Why it's different</div>
        <h2>Most "AI teams" live on your laptop. Yours lives in your business.</h2>
        <div className="card mt-24 table-wrap">
          <table className="table compare">
            <thead><tr><th></th><th>Bureau</th><th>Typical desktop AI team apps</th></tr></thead>
            <tbody>{COMPARE.map(([a, b, c]) => <tr key={a}><td><b>{a}</b></td><td>{b}</td><td className="muted">{c}</td></tr>)}</tbody>
          </table>
        </div>
      </section>

      <section className="band" id="pricing">
        <div className="kicker">Pricing</div>
        <h2>One price for the whole team.</h2>
        <p className="muted">Every plan starts with a {plans?.trial_days ?? 14}-day free trial. No card needed to try it.</p>
        <div className="grid grid-3 mt-24">
          {(plans?.plans ?? []).map((p: any, i: number) => (
            <div key={p.id} className={`card price-card ${i === 1 ? "featured" : ""}`}>
              <div className="row"><b style={{ fontSize: 18 }}>{p.name}</b>{i === 1 && <Badge tone="warn">Most popular</Badge>}</div>
              <div className="price">{p.price_label}</div>
              <div className="small muted">{p.blurb}</div>
              <ul className="check-list small">
                <li>{p.seats} people on your account</li>
                <li>Up to {p.managers} managers, unlimited workers</li>
                <li>CRM, invoices, inbox, content, knowledge</li>
                <li>Content guides and searchable examples</li>
                {i > 0 && <li>MCP server, API and webhooks</li>}
              </ul>
              <Link to="/signup" className={`btn ${i === 1 ? "" : "primary"}`}>Start free trial</Link>
            </div>
          ))}
        </div>
        <p className="small muted mt-16">AI usage is billed by your provider at their rates when you use your own key. Set a monthly cap in the app.</p>
      </section>

      <section className="band">
        <div className="kicker">Questions</div>
        <h2>Quick answers.</h2>
        <div className="grid grid-2 mt-24">
          {FAQ.map(([q, a]) => (
            <div key={q} className="card feature"><h3 style={{ marginTop: 0 }}>{q}</h3><p>{a}</p></div>
          ))}
        </div>
      </section>

      <section className="band" style={{ textAlign: "center" }}>
        <HeroStamp size={360} />
        <h2 style={{ margin: "8px auto 0" }}>Hand off the busywork <em>today.</em></h2>
        <Link to="/signup" className="btn accent lg mt-24">Build your OS <I.arrow /></Link>
      </section>
      <footer className="footer">
        <span>© {new Date().getFullYear()} Bureau</span>
        <span className="spacer" />
        <a href="/llms.txt">For AI agents</a>
        <a href="/openapi.json">API</a>
        <Link to="/login">Sign in</Link>
      </footer>
    </div>
  );
}

function HeroMock() {
  return (
    <div className="mock">
      <div className="mock-bar"><i /><i /><i /></div>
      <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="msg user" style={{ margin: 0 }}><div className="bubble">Chase the deposits that aren't in yet, and tell me where money stands.</div></div>
        <div className="event-line" style={{ margin: "0 0 0 4px" }}><I.arrow style={{ width: 14 }} /> Asked Otto (Money) to: chase unpaid deposits</div>
        <div className="msg assistant" style={{ margin: 0 }}>
          <AgentAvatar name="Atlas" color="#0a0a0a" />
          <div className="bubble" style={{ maxWidth: "100%" }}>
            <div className="who">Atlas · CEO</div>
            <div>Two deposits were outstanding ($2,060). Otto drafted friendly reminders; one needs your OK. You're owed $4,350 in total and $850 of it is overdue.</div>
            <div className="mt-8"><BarChart height={130} labels={["W1", "W2", "W3", "W4", "W5", "W6"]} series={[{ name: "Paid", values: [1800, 2600, 1500, 3200, 2100, 4700] }]} format={(v) => `$${Math.round(v / 100) / 10}k`} /></div>
          </div>
        </div>
        <div className="card qcard approval" style={{ padding: 14 }}>
          <div className="small muted">Otto · needs your OK</div>
          <div style={{ fontWeight: 650 }}>Send reminder to priya@example.com?</div>
          <div className="row mt-8"><span className="btn sm primary">Approve</span><span className="btn sm">Decline</span></div>
        </div>
      </div>
    </div>
  );
}
