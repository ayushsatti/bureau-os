import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { config, type OidcProvider } from "../config.js";
import { insert, one, run } from "../db.js";
import { b64urlSha256, id, now, token, HttpError } from "../util.js";

/**
 * Sign in with Claude, Sign in with ChatGPT and Google, all as standard OpenID Connect
 * (authorization code + PKCE). Endpoints are the providers' published ones and can be overridden by env.
 *
 *  - Claude:  issuer https://identity.anthropic.com/users, client from the Claude Console (OAuth apps). Identity only.
 *  - ChatGPT: issuer https://auth.openai.com, client id from OpenAI (Sign in with ChatGPT). Identity only here.
 *  - Google:  issuer https://accounts.google.com.
 */
interface ProviderDef {
  label: string;
  issuer: string;
  authorize: string;
  token: string;
  jwks: string;
  scope: string;
  tokenAuth: "client_secret_post" | "client_secret_basic";
  /** Some providers return iss on the redirect (RFC 9207); when present it must match. */
  callbackIss?: string;
}

const DEFAULTS: Record<OidcProvider, ProviderDef> = {
  claude: {
    label: "Claude",
    issuer: "https://identity.anthropic.com/users",
    authorize: "https://auth.claude.com/oauth/authorize",
    token: "https://auth.claude.com/v1/oauth/token",
    jwks: "https://identity.anthropic.com/users/jwks.json",
    scope: "openid email profile",
    tokenAuth: "client_secret_post",
    callbackIss: "https://identity.anthropic.com/users",
  },
  chatgpt: {
    label: "ChatGPT",
    issuer: "https://auth.openai.com",
    authorize: "https://auth.openai.com/api/accounts/authorize",
    token: "https://auth.openai.com/api/accounts/oauth/token",
    jwks: "https://auth.openai.com/.well-known/jwks.json",
    scope: "openid profile email",
    tokenAuth: "client_secret_basic",
  },
  google: {
    label: "Google",
    issuer: "https://accounts.google.com",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    jwks: "https://www.googleapis.com/oauth2/v3/certs",
    scope: "openid email profile",
    tokenAuth: "client_secret_post",
  },
};

export function providerDef(p: OidcProvider): ProviderDef {
  const d = DEFAULTS[p];
  const E = (k: string) => process.env[`${p.toUpperCase()}_OIDC_${k}`];
  return { ...d, issuer: E("ISSUER") ?? d.issuer, authorize: E("AUTHORIZE_URL") ?? d.authorize, token: E("TOKEN_URL") ?? d.token, jwks: E("JWKS_URL") ?? d.jwks, callbackIss: E("ISSUER") ?? d.callbackIss };
}

export const isProvider = (p: string): p is OidcProvider => p in DEFAULTS;
export const providerEnabled = (p: OidcProvider) => !!config.oidc[p].clientId;
export function enabledProviders() {
  return (Object.keys(DEFAULTS) as OidcProvider[]).map((p) => ({ id: p, label: DEFAULTS[p].label, enabled: providerEnabled(p) }));
}
export const redirectUri = (p: OidcProvider) => `${config.baseUrl}/auth/oidc/${p}/callback`;

export function startUrl(p: OidcProvider, opts: { linkUserId?: string | null; returnTo?: string | null }) {
  const c = config.oidc[p];
  if (!c.clientId) throw new HttpError(400, `${DEFAULTS[p].label} sign-in isn't set up on this server yet.`, "provider_disabled");
  const def = providerDef(p);
  const state = token(24);
  const nonce = token(24);
  const verifier = token(48); // 64 chars, within PKCE's 43-128
  run("DELETE FROM oauth_states WHERE created_at < ?", new Date(Date.now() - 15 * 60000).toISOString());
  insert("oauth_states", { state, provider: p, nonce, verifier, link_user_id: opts.linkUserId ?? null, return_to: opts.returnTo ?? null, created_at: now() });
  const url = new URL(def.authorize);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: c.clientId,
    redirect_uri: redirectUri(p),
    scope: def.scope,
    state,
    nonce,
    code_challenge: b64urlSha256(verifier),
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export interface OidcIdentity {
  provider: OidcProvider;
  subject: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
  linkUserId: string | null;
  returnTo: string | null;
}

export async function finishCallback(p: OidcProvider, query: Record<string, string | undefined>): Promise<OidcIdentity> {
  if (query.error) throw new HttpError(400, query.error === "access_denied" ? "Sign-in was cancelled." : `Sign-in failed: ${query.error_description ?? query.error}`, "oidc_error");
  const st = query.state ? one<{ state: string; provider: string; nonce: string; verifier: string; link_user_id: string | null; return_to: string | null; created_at: string }>("SELECT * FROM oauth_states WHERE state = ?", query.state) : undefined;
  if (!st || st.provider !== p) throw new HttpError(400, "This sign-in link has expired. Please try again.", "bad_state");
  run("DELETE FROM oauth_states WHERE state = ?", st.state); // single use
  if (Date.now() - new Date(st.created_at).getTime() > 15 * 60000) throw new HttpError(400, "This sign-in link has expired. Please try again.", "bad_state");
  const def = providerDef(p);
  if (query.iss && def.callbackIss && query.iss !== def.callbackIss) throw new HttpError(400, "Sign-in response came from an unexpected issuer.", "bad_issuer");
  if (!query.code) throw new HttpError(400, "Missing authorization code.", "no_code");

  const c = config.oidc[p];
  const body = new URLSearchParams({ grant_type: "authorization_code", code: query.code, redirect_uri: redirectUri(p), client_id: c.clientId, code_verifier: st.verifier });
  const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded", accept: "application/json" };
  if (def.tokenAuth === "client_secret_basic" && c.clientSecret) headers.authorization = `Basic ${Buffer.from(`${encodeURIComponent(c.clientId)}:${encodeURIComponent(c.clientSecret)}`).toString("base64")}`;
  else if (c.clientSecret) body.set("client_secret", c.clientSecret);
  const res = await fetch(def.token, { method: "POST", headers, body, signal: AbortSignal.timeout(15000) });
  const json = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string; error_description?: string };
  if (!res.ok || typeof json.id_token !== "string") throw new HttpError(400, `Couldn't finish signing in with ${def.label}${json.error ? ` (${json.error})` : ""}.`, "token_exchange");

  let jwks = jwksCache.get(def.jwks);
  if (!jwks) jwksCache.set(def.jwks, (jwks = createRemoteJWKSet(new URL(def.jwks))));
  let claims: JWTPayload & Record<string, unknown>;
  try {
    ({ payload: claims } = await jwtVerify(json.id_token, jwks, { issuer: def.issuer, audience: c.clientId, clockTolerance: 60 }));
  } catch (e: any) {
    throw new HttpError(400, `${def.label} sign-in couldn't be verified (${e?.code ?? "invalid token"}).`, "bad_id_token");
  }
  if (claims.nonce !== st.nonce) throw new HttpError(400, "Sign-in check failed (nonce).", "bad_nonce");
  if (!claims.sub) throw new HttpError(400, "Sign-in response had no account id.", "no_sub");
  return {
    provider: p,
    subject: String(claims.sub),
    email: typeof claims.email === "string" ? claims.email.toLowerCase() : null,
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
    name: typeof claims.name === "string" ? claims.name : null,
    picture: typeof claims.picture === "string" ? claims.picture : null,
    linkUserId: st.link_user_id,
    returnTo: st.return_to,
  };
}

export function linkIdentity(userId: string, ident: OidcIdentity) {
  insert("identities", { id: id("idn"), user_id: userId, provider: ident.provider, subject: ident.subject, email: ident.email, created_at: now() });
}
