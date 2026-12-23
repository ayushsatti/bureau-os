import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Critter } from "../components/Critters";
import { api } from "../lib/api";
import { useBoot } from "../lib/store";
import { Badge, Button, Field, useAction } from "../components/ui";
import { EngineCards, type EnginesInfo } from "../components/Engines";
import { I } from "../components/icons";

const DEFAULT_ROUTINES = ["weekly-plan", "client-replies", "chase-deposits", "content-calendar"];

/**
 * First run: 1) connect an AI (Claude Code / Codex on this computer, or an API key),
 * 2) a short company form, 3) the AI writes the company brief, ICPs and rules, and the team is built.
 */
export default function Onboarding() {
  const { boot, reload } = useBoot();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const local = !!boot?.app.local;
  const hasKey = !!(boot?.keys.length || boot?.app.platform_keys.anthropic || boot?.app.platform_keys.openai);
  const [step, setStep] = useState(Number(params.get("step")) || (hasKey || Object.values(boot?.app.engines_ready ?? {}).some(Boolean) ? 2 : 1));
  const [engines, setEngines] = useState<EnginesInfo | null>(null);
  const [showKey, setShowKey] = useState(!local);
  const [key, setKey] = useState({ provider: "anthropic", value: "" });
  const prof = boot?.workspace?.profile ?? {};
  const [f, setF] = useState({
    business_name: prof.business_name ?? (boot?.workspace?.name && boot.workspace.name !== "My business" ? boot.workspace.name : ""),
    website: prof.website ?? "",
    what_you_sell: prof.what_you_sell ?? "",
    customers: prof.customers ?? "",
    offers_and_prices: prof.offers ?? "",
    location: prof.location ?? "",
    tone: prof.tone ?? "",
    goals: prof.goals ?? "",
    competitors: "",
    never_do: "",
  });
  const [result, setResult] = useState<any>(null);
  const [phase, setPhase] = useState<"idle" | "brief" | "team" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useAction();
  const connected = hasKey || !!engines?.connected;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const build = async () => {
    setStep(3);
    setError(null);
    setPhase("brief");
    let brief: any = null;
    try {
      brief = await api.post("/api/app/company/brief", { form: f });
      setResult(brief);
    } catch (e: any) {
      setError(e.message);
    }
    setPhase("team");
    try {
      const profile = { business_name: f.business_name, what_you_sell: f.what_you_sell, customers: f.customers, week_eaters: f.goals, website: f.website, voice: f.tone, location: f.location, goals: f.goals };
      if (!boot?.workspace?.onboarded) {
        const plan = await api.post("/api/app/onboarding/design", { profile });
        await api.post("/api/app/onboarding/apply", { profile, plan, routines: plan.routines?.length ? plan.routines : DEFAULT_ROUTINES, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, start: false });
      }
      await reload();
      setPhase(brief ? "done" : "error");
    } catch (e: any) {
      setError(e.message);
      setPhase("error");
    }
  };

  return (
    <div className="setup">
      <div className="setup-inner">
        <div className="row" style={{ justifyContent: "center", gap: 10, marginBottom: 6 }}>
          <Critter kind={step === 1 ? "tack" : step === 2 ? "clip" : "stampy"} size={step === 2 ? 96 : 64} motion={step === 2 ? "wobble" : "bob"} />
        </div>
        <div className="row mb-16" style={{ justifyContent: "center", gap: 8 }}>
          {[1, 2, 3].map((n) => <span key={n} className={`step-dot ${n <= step ? "on" : ""}`} />)}
        </div>

        {step === 1 && (
          <div className="card window" style={{ padding: 32 }}>
            <div className="kicker">Step 1 of 3</div>
            <h1 className="page-title">Connect your AI.</h1>
            <p className="muted">
              {local
                ? "Bureau works through Claude Code and Codex on this computer, signed in with your own account. Your sign-in stays with them: Bureau never sees your password or tokens. Connect one or both."
                : "Your team runs on Claude or ChatGPT through your own API key. You pay the provider directly and set a monthly cap."}
            </p>
            {local && <div className="mt-16"><EngineCards onChange={setEngines} /></div>}
            {local && !showKey && <button className="linkish small mt-16" onClick={() => setShowKey(true)}>Use an API key instead</button>}
            {showKey && (
              <div className="card flat pad mt-16 col gap-16">
                <Field label={key.provider === "anthropic" ? "Anthropic API key" : "OpenAI API key"} hint={<>It's encrypted on this computer and never shown again. Usage is billed by {key.provider === "anthropic" ? "Anthropic" : "OpenAI"}.</>}>
                  <div className="row">
                    <select className="select" style={{ maxWidth: 150 }} value={key.provider} onChange={(e) => setKey({ ...key, provider: e.target.value })}>
                      <option value="anthropic">Claude</option>
                      <option value="openai">ChatGPT</option>
                    </select>
                    <input className="input grow" type="password" autoComplete="off" value={key.value} onChange={(e) => setKey({ ...key, value: e.target.value })} placeholder={key.provider === "anthropic" ? "sk-ant-…" : "sk-…"} />
                    <Button variant="primary" disabled={busy || key.value.length < 10} onClick={() => run(async () => { await api.put(`/api/app/keys/${key.provider}`, { key: key.value }); setKey({ ...key, value: "" }); await reload(); }, "Key checked and saved")}>Save</Button>
                  </div>
                </Field>
              </div>
            )}
            <div className="row mt-24">
              <Button variant="ghost" onClick={() => setStep(2)}>I'll connect later</Button>
              <span className="spacer" />
              <Button variant="primary" size="lg" disabled={!connected} onClick={() => setStep(2)}>Continue <I.arrow /></Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="card window" style={{ padding: 32 }}>
            <div className="kicker">Step 2 of 3 · about two minutes</div>
            <h1 className="page-title">Tell it about your company.</h1>
            <p className="muted">Plain words are perfect. From this, your AI writes your company brief, ideal customer profiles (ICPs), voice and house rules, and builds a team around them.</p>
            <div className="col gap-16 mt-16">
              <div className="grid grid-2">
                <Field label="Company name"><input className="input" value={f.business_name} onChange={set("business_name")} placeholder="Northlight Studio" /></Field>
                <Field label="Website (optional)"><input className="input" value={f.website} onChange={set("website")} placeholder="https://" /></Field>
              </div>
              <Field label="What do you sell?"><textarea className="textarea" rows={3} value={f.what_you_sell} onChange={set("what_you_sell")} placeholder="Brand and social videos for clinics. Packages from $1,200, 50% upfront." /></Field>
              <Field label="Who buys from you?"><textarea className="textarea" rows={2} value={f.customers} onChange={set("customers")} placeholder="Owners of small dental and physio clinics who want more local patients." /></Field>
              <div className="grid grid-2">
                <Field label="Main offers and prices (optional)"><textarea className="textarea" rows={2} value={f.offers_and_prices} onChange={set("offers_and_prices")} placeholder="Starter video pack $1,200; monthly content $900/mo" /></Field>
                <Field label="Goals for the next 90 days"><textarea className="textarea" rows={2} value={f.goals} onChange={set("goals")} placeholder="10 new clinic clients; stop chasing invoices" /></Field>
              </div>
              <div className="grid grid-2">
                <Field label="How should you sound?"><input className="input" value={f.tone} onChange={set("tone")} placeholder="Warm, calm, no hype" /></Field>
                <Field label="Where are you based?"><input className="input" value={f.location} onChange={set("location")} placeholder="Pune, India" /></Field>
              </div>
              <div className="grid grid-2">
                <Field label="Competitors (optional)"><input className="input" value={f.competitors} onChange={set("competitors")} placeholder="Names or websites" /></Field>
                <Field label="Anything the team must never do?"><input className="input" value={f.never_do} onChange={set("never_do")} placeholder="Discount without asking; share client details" /></Field>
              </div>
            </div>
            <div className="row mt-24">
              <Button variant="ghost" onClick={() => setStep(1)}><I.back /> Back</Button>
              <span className="spacer" />
              <Button variant="primary" size="lg" disabled={!f.business_name || !f.what_you_sell} onClick={build}>Write my brief and build the team <I.arrow /></Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="card window" style={{ padding: 32 }}>
            <div className="kicker">Step 3 of 3</div>
            <h1 className="page-title">{phase === "done" ? <>Ready. <em>Say hello.</em></> : phase === "error" ? "Almost there." : "Setting things up…"}</h1>
            <div className="col gap-6 mt-16">
              <Line done={phase !== "brief"} active={phase === "brief"} text={error && !result ? "Couldn't write the brief yet" : "Writing your company brief, ICPs and house rules"} bad={!!error && !result} />
              <Line done={phase === "done" || (phase === "error" && !!boot?.workspace?.onboarded)} active={phase === "team"} text="Building your team: a CEO and managers for each part of the business" />
            </div>
            {error && <div className="banner mt-16">{error}{!connected && " Connect an AI first, then try again."}</div>}
            {result?.brief && (
              <div className="col gap-16 mt-24">
                <div className="small">{result.brief.summary}</div>
                <div className="section-title">Ideal customers</div>
                <div className="grid grid-2" style={{ gap: 10 }}>
                  {result.brief.icps.map((i: any) => (
                    <div key={i.name} className="card flat pad col gap-6">
                      <b>{i.name}</b>
                      <div className="small muted">{i.who}</div>
                      <div className="tiny"><b>Line that lands:</b> {i.message}</div>
                    </div>
                  ))}
                </div>
                <div className="section-title">House rules ({result.saved.rules})</div>
                <ul className="check-list small">{result.brief.rules.slice(0, 6).map((r: string) => <li key={r}>{r}</li>)}</ul>
              </div>
            )}
            <div className="row mt-24">
              {phase === "error" && <Button variant="ghost" onClick={() => setStep(2)}><I.back /> Back</Button>}
              {phase === "error" && <Button onClick={build}>Try again</Button>}
              <span className="spacer" />
              <Button variant="primary" size="lg" disabled={phase === "brief" || phase === "team"} onClick={() => nav("/app", { replace: true })}>
                Open the chat <I.arrow />
              </Button>
            </div>
            {result?.brief?.first_tasks?.length > 0 && phase === "done" && (
              <div className="tiny muted mt-16">Try first: {result.brief.first_tasks.slice(0, 3).join(" · ")}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Line({ done, active, text, bad }: { done: boolean; active: boolean; text: string; bad?: boolean }) {
  return (
    <div className="row small">
      {bad ? <I.x style={{ width: 16, color: "var(--bad)" }} /> : done ? <I.check style={{ width: 16, color: "var(--good)" }} /> : active ? <span className="spinner" /> : <span className="dot" />}
      <span className={done || active ? "" : "muted"}>{text}</span>
      {done && !bad && <Badge tone="good">done</Badge>}
    </div>
  );
}
