import { useEffect, useState } from "react";
import { Critter } from "../components/Critters";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { Button, Field } from "../components/ui";
import { I } from "../components/icons";

interface Providers { providers: { id: string; label: string; enabled: boolean }[]; signup_open: boolean; email_enabled: boolean }

function useProviders() {
  const [p, setP] = useState<Providers | null>(null);
  useEffect(() => void api.get<Providers>("/auth/providers").then(setP).catch(() => {}), []);
  return p;
}

const GLYPH: Record<string, string> = { claude: "C", chatgpt: "G", google: "G" };

function SSO({ providers, returnTo }: { providers: Providers | null; returnTo: string }) {
  const list = (providers?.providers ?? []).filter((p) => p.enabled);
  const order = ["claude", "chatgpt", "google"];
  list.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  if (!list.length) return null;
  return (
    <>
      <div className="sso">
        {list.map((p) => (
          <a key={p.id} className="btn" href={`/auth/oidc/${p.id}/start?return=${encodeURIComponent(returnTo)}`} {...(p.id === "chatgpt" ? { "data-oai-siwc-button": "" } : {})} aria-label={`Continue with ${p.label}`}>
            <span className="avatar sm" style={{ background: p.id === "claude" ? "#C46A47" : p.id === "chatgpt" ? "#1F1F1F" : "#3B6FD8" }}>{GLYPH[p.id]}</span>
            Continue with {p.label}
          </a>
        ))}
      </div>
      <div className="divider">or with email</div>
    </>
  );
}

function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-wrap">
      <div className="auth-art">
        <Link to="/" className="row" style={{ textDecoration: "none", color: "inherit" }}><span className="monogram">B</span><b>Bureau</b></Link>
        <div>
          <div className="serif">The back office that <em>runs itself.</em></div>
          <p style={{ opacity: 0.75, maxWidth: 440, fontSize: 16 }}>A CEO, managers and workers made of AI, working inside your own clients, invoices, inbox and content. You make the calls. They do the rest.</p>
        </div>
        <div className="row" style={{ gap: 6, alignItems: "flex-end" }}>
          <Critter kind="stampy" size={96} />
          <Critter kind="clip" size={120} motion="wobble" />
          <Critter kind="tack" size={56} />
          <Critter kind="blot" size={70} />
        </div>
        <div className="row small" style={{ opacity: 0.7, gap: 18 }}><span>Claude or ChatGPT</span><span>Works on your phone</span><span>Nothing sent without your OK</span></div>
      </div>
      <div className="auth-form">{children}</div>
    </div>
  );
}

export function Login() {
  const providers = useProviders();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [f, setF] = useState({ email: "", password: "" });
  const [error, setError] = useState(params.get("error"));
  const [busy, setBusy] = useState(false);
  const returnTo = params.get("return") ?? "/app";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/auth/login", f);
      nav(returnTo);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthLayout>
      <h1 className="page-title">Welcome back</h1>
      <p className="muted mb-16">Sign in to your OS.</p>
      <SSO providers={providers} returnTo={returnTo} />
      <form className="col gap-16" onSubmit={submit}>
        <Field label="Email"><input className="input" type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Password"><input className="input" type="password" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        {error && <div className="err">{error}</div>}
        <Button variant="primary" size="lg" disabled={busy}>Sign in</Button>
      </form>
      <div className="row small mt-16"><Link to="/forgot">Forgot password?</Link><span className="spacer" />{providers?.signup_open !== false && <span>New here? <Link to={`/signup${params.get("return") ? `?return=${encodeURIComponent(returnTo)}` : ""}`}>Create an account</Link></span>}</div>
    </AuthLayout>
  );
}

export function Signup() {
  const providers = useProviders();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", email: "", password: "", business: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const returnTo = params.get("return") ?? "/app/onboarding";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/auth/signup", f);
      nav(returnTo);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  if (providers && !providers.signup_open) return <AuthLayout><h1 className="page-title">Invite only</h1><p className="muted">Sign-ups are closed on this server. Ask the owner for an invite.</p><Link to="/login">Sign in</Link></AuthLayout>;
  return (
    <AuthLayout>
      <h1 className="page-title">Build your OS</h1>
      <p className="muted mb-16">Takes about three minutes.</p>
      <SSO providers={providers} returnTo={returnTo} />
      <form className="col gap-16" onSubmit={submit}>
        <div className="grid grid-2">
          <Field label="Your name"><input className="input" required autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Business"><input className="input" value={f.business} onChange={(e) => setF({ ...f, business: e.target.value })} /></Field>
        </div>
        <Field label="Email"><input className="input" type="email" required autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Password" hint="At least 8 characters"><input className="input" type="password" required minLength={8} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        {error && <div className="err">{error}</div>}
        <Button variant="primary" size="lg" disabled={busy}>Create account</Button>
      </form>
      <div className="small mt-16">Already have one? <Link to="/login">Sign in</Link></div>
    </AuthLayout>
  );
}

export function Forgot() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <AuthLayout>
      <h1 className="page-title">Reset password</h1>
      <form className="col gap-16 mt-16" onSubmit={async (e) => { e.preventDefault(); const r = await api.post("/auth/password/forgot", { email }); setMsg(r.message); }}>
        <Field label="Email"><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Button variant="primary" size="lg">Send reset link</Button>
        {msg && <div className="banner info">{msg}</div>}
      </form>
      <Link className="small mt-16" to="/login">Back to sign in</Link>
    </AuthLayout>
  );
}

export function Reset() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <AuthLayout>
      <h1 className="page-title">Choose a new password</h1>
      <form className="col gap-16 mt-16" onSubmit={async (e) => { e.preventDefault(); try { await api.post("/auth/password/reset", { token: params.get("token"), password }); nav("/app"); } catch (err: any) { setError(err.message); } }}>
        <Field label="New password"><input className="input" type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {error && <div className="err">{error}</div>}
        <Button variant="primary" size="lg">Save and sign in</Button>
      </form>
    </AuthLayout>
  );
}

export function Invite() {
  const { token } = useParams();
  const nav = useNavigate();
  const [inv, setInv] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<any>(undefined);
  useEffect(() => {
    api.get(`/auth/invite/${token}`).then(setInv).catch((e) => setError(e.message));
    api.get("/auth/me").then((r) => setMe(r.user)).catch(() => setMe(null));
  }, [token]);
  return (
    <AuthLayout>
      {error ? <><h1 className="page-title">Invite expired</h1><p className="muted">{error}</p></> : !inv ? <span className="spinner" /> : (
        <>
          <h1 className="page-title">Join {inv.workspace}</h1>
          <p className="muted">You've been invited as {inv.role} ({inv.email}).</p>
          {me ? <Button variant="primary" size="lg" onClick={async () => { await api.post(`/auth/invite/${token}/accept`); nav("/app"); }}>Accept invite <I.arrow /></Button> : (
            <div className="row mt-16"><Link className="btn primary lg" to={`/signup?return=/invite/${token}`}>Create account</Link><Link className="btn lg" to={`/login?return=/invite/${token}`}>Sign in</Link></div>
          )}
        </>
      )}
    </AuthLayout>
  );
}
