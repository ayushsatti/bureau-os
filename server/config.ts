import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";

/** Load a .env file (KEY=VALUE lines) without overriding real environment variables. */
function loadDotEnv(file: string) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = value;
  }
}
loadDotEnv(path.resolve(process.cwd(), ".env"));

const env = (k: string, d = "") => (process.env[k] ?? d).trim();
const bool = (k: string, d = false) => {
  const v = env(k);
  return v ? ["1", "true", "yes", "on"].includes(v.toLowerCase()) : d;
};
const int = (k: string, d: number) => {
  const n = parseInt(env(k), 10);
  return Number.isFinite(n) ? n : d;
};

const dataDir = path.resolve(env("DATA_DIR", "./data"));
fs.mkdirSync(dataDir, { recursive: true });

/** APP_SECRET encrypts stored API keys and signs tokens. Generated once and kept in DATA_DIR if not set. */
function appSecret(): string {
  const fromEnv = env("APP_SECRET");
  if (fromEnv) return fromEnv;
  const file = path.join(dataDir, ".app-secret");
  if (fs.existsSync(file)) return fs.readFileSync(file, "utf8").trim();
  const s = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(file, s, { mode: 0o600 });
  return s;
}

export const config = {
  env: env("NODE_ENV", "development"),
  isProd: env("NODE_ENV") === "production",
  isTest: env("NODE_ENV") === "test",
  port: int("PORT", 8080),
  host: env("HOST", "0.0.0.0"),
  baseUrl: env("BASE_URL", "http://localhost:8080").replace(/\/$/, ""),
  dataDir,
  dbFile: env("DATABASE_FILE", path.join(dataDir, "bureau.db")),
  secret: appSecret(),

  brand: {
    name: env("APP_NAME", "Bureau"),
    tagline: env("APP_TAGLINE", "Your business, run by a team that never clocks out."),
    supportEmail: env("SUPPORT_EMAIL", ""),
    company: env("APP_COMPANY", ""),
  },

  signup: {
    open: bool("SIGNUP_OPEN", true),
    superadmins: env("SUPERADMIN_EMAILS").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
  },

  oidc: {
    google: { clientId: env("GOOGLE_CLIENT_ID"), clientSecret: env("GOOGLE_CLIENT_SECRET") },
    claude: { clientId: env("CLAUDE_CLIENT_ID"), clientSecret: env("CLAUDE_CLIENT_SECRET") },
    chatgpt: {
      clientId: env("CHATGPT_CLIENT_ID"),
      clientSecret: env("CHATGPT_CLIENT_SECRET"),
    },
  },

  smtp: {
    host: env("SMTP_HOST"),
    port: int("SMTP_PORT", 587),
    secure: bool("SMTP_SECURE", false),
    user: env("SMTP_USER"),
    pass: env("SMTP_PASS"),
    from: env("SMTP_FROM", ""),
  },

  billing: {
    enabled: bool("BILLING_ENABLED", false),
    stripeSecret: env("STRIPE_SECRET_KEY"),
    stripeWebhookSecret: env("STRIPE_WEBHOOK_SECRET"),
    trialDays: int("TRIAL_DAYS", 14),
    prices: {
      starter: env("STRIPE_PRICE_STARTER"),
      growth: env("STRIPE_PRICE_GROWTH"),
      scale: env("STRIPE_PRICE_SCALE"),
    },
    /** What the pricing page shows; set these to match your Stripe prices. */
    labels: {
      starter: env("PLAN_LABEL_STARTER", "$49/mo"),
      growth: env("PLAN_LABEL_GROWTH", "$99/mo"),
      scale: env("PLAN_LABEL_SCALE", "$249/mo"),
    },
  },

  ai: {
    /** Optional platform keys: used for workspaces that have not added their own key (hosted plans). */
    anthropicKey: env("ANTHROPIC_API_KEY"),
    openaiKey: env("OPENAI_API_KEY"),
    concurrency: int("AGENT_CONCURRENCY", 4),
    maxTurns: int("AGENT_MAX_TURNS", 24),
    /** "mock" is used only by the automated tests. */
    forceProvider: env("AI_FORCE_PROVIDER"),
  },

  push: {
    publicKey: env("VAPID_PUBLIC_KEY"),
    privateKey: env("VAPID_PRIVATE_KEY"),
    subject: env("VAPID_SUBJECT", "mailto:admin@example.com"),
  },

  contentLibraryDir: env("CONTENT_LIBRARY_DIR", path.resolve("vendor/content-creation")),
  skillsLibraryDir: env("SKILLS_LIBRARY_DIR", path.resolve("vendor/skills")),
  runWorkers: bool("RUN_WORKERS", true),

  /**
   * Local mode: the desktop app. No sign-in screen; one owner on this computer.
   * The desktop shell passes a random LOCAL_TOKEN each launch and sets it as a cookie in its own window,
   * so other programs and web pages on the computer can't use the local server.
   */
  local: {
    enabled: bool("BUREAU_LOCAL", false),
    token: env("LOCAL_TOKEN"),
    /** Folder the local agents may work in when running commands (defaults to the user's home folder). */
    workDir: env("BUREAU_WORKDIR", process.env.USERPROFILE || process.env.HOME || process.cwd()),
  },
};

export type OidcProvider = keyof typeof config.oidc;
