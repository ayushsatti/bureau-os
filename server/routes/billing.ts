import type { FastifyInstance } from "fastify";
import Stripe from "stripe";
import { z } from "zod";
import { config } from "../config.js";
import { all, one, update } from "../db.js";
import { HttpError, badRequest } from "../util.js";
import { requireCtx, authOf } from "./context.js";
import { logActivity } from "../services/events.js";

/** Plans for selling the OS. Prices live in Stripe; set the price ids in the environment. */
export const PLANS = [
  { id: "starter", name: "Starter", seats: 2, managers: 3, blurb: "For a solo owner getting the busywork off their plate." },
  { id: "growth", name: "Growth", seats: 5, managers: 5, blurb: "For a small team: every manager, routines, API and MCP." },
  { id: "scale", name: "Scale", seats: 20, managers: 8, blurb: "For agencies and multi-location businesses." },
] as const;

let stripe: Stripe | null = null;
function client() {
  if (!config.billing.enabled || !config.billing.stripeSecret) throw new HttpError(400, "Billing isn't set up on this server.", "billing_disabled");
  return (stripe ??= new Stripe(config.billing.stripeSecret));
}

export async function billingRoutes(app: FastifyInstance) {
  app.get("/api/billing/plans", async () => ({
    enabled: config.billing.enabled,
    trial_days: config.billing.trialDays,
    plans: PLANS.map((p) => ({ ...p, price_label: config.billing.labels[p.id], available: !!config.billing.prices[p.id] })),
  }));

  app.post("/api/billing/checkout", async (req) => {
    const ctx = requireCtx(req, { minRole: "owner", allowApiKey: false, allowLocked: true });
    const { plan } = z.object({ plan: z.enum(["starter", "growth", "scale"]) }).parse(req.body);
    const price = config.billing.prices[plan];
    if (!price) throw badRequest("That plan isn't available yet.");
    const s = client();
    const ws = one<any>("SELECT * FROM workspaces WHERE id = ?", ctx.workspaceId);
    const user = authOf(req).user!;
    let customer = ws.stripe_customer_id as string | null;
    if (!customer) {
      const c = await s.customers.create({ email: user.email, name: ws.name, metadata: { workspace_id: ws.id } });
      customer = c.id;
      update("workspaces", ws.id, { stripe_customer_id: customer });
    }
    const session = await s.checkout.sessions.create({
      mode: "subscription",
      customer,
      line_items: [{ price, quantity: 1 }],
      success_url: `${config.baseUrl}/app/settings/billing?checkout=success`,
      cancel_url: `${config.baseUrl}/app/settings/billing?checkout=cancelled`,
      client_reference_id: ws.id,
      subscription_data: { metadata: { workspace_id: ws.id, plan } },
      allow_promotion_codes: true,
    });
    return { url: session.url };
  });

  app.post("/api/billing/portal", async (req) => {
    const ctx = requireCtx(req, { minRole: "owner", allowApiKey: false, allowLocked: true });
    const ws = one<any>("SELECT stripe_customer_id FROM workspaces WHERE id = ?", ctx.workspaceId);
    if (!ws?.stripe_customer_id) throw badRequest("There's no subscription yet.");
    const session = await client().billingPortal.sessions.create({ customer: ws.stripe_customer_id, return_url: `${config.baseUrl}/app/settings/billing` });
    return { url: session.url };
  });

  // Stripe needs the raw body to verify the signature.
  app.register(async (scoped) => {
    scoped.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) => done(null, body));
    scoped.post("/api/billing/webhook", async (req, reply) => {
      if (!config.billing.stripeWebhookSecret) return reply.code(400).send({ error: "Webhook secret not set" });
      let event: Stripe.Event;
      try {
        event = client().webhooks.constructEvent(req.body as Buffer, String(req.headers["stripe-signature"] ?? ""), config.billing.stripeWebhookSecret);
      } catch (e: any) {
        return reply.code(400).send({ error: `Bad signature: ${e?.message}` });
      }
      handleStripeEvent(event);
      return { received: true };
    });
  });
}

export function handleStripeEvent(event: Stripe.Event) {
  const obj: any = event.data.object;
  if (event.type === "checkout.session.completed" && obj.mode === "subscription") {
    const ws = obj.client_reference_id as string | null;
    if (ws) update("workspaces", ws, { stripe_customer_id: obj.customer, stripe_subscription_id: obj.subscription, subscription_status: "active" });
  }
  if (event.type.startsWith("customer.subscription.")) {
    const wsId = obj.metadata?.workspace_id ?? one<{ id: string }>("SELECT id FROM workspaces WHERE stripe_customer_id = ?", obj.customer)?.id;
    if (!wsId) return;
    const status = event.type === "customer.subscription.deleted" ? "canceled" : obj.status;
    update("workspaces", wsId, { subscription_status: status, stripe_subscription_id: obj.id, plan: obj.metadata?.plan ?? undefined });
    logActivity(wsId, { type: "system", name: "Billing" }, "billing.subscription_" + status);
  }
}

export async function adminRoutes(app: FastifyInstance) {
  app.get("/api/admin/overview", async (req) => {
    const auth = authOf(req);
    if (!auth.user?.is_superadmin) throw new HttpError(403, "Admins only.");
    const workspaces = all<any>(
      `SELECT w.id, w.name, w.slug, w.plan, w.subscription_status, w.trial_ends_at, w.created_at, w.onboarded,
        (SELECT COUNT(*) FROM memberships m WHERE m.workspace_id = w.id) AS members,
        (SELECT COUNT(*) FROM jobs j WHERE j.workspace_id = w.id) AS jobs,
        (SELECT COALESCE(SUM(cost_usd),0) FROM usage u WHERE u.workspace_id = w.id AND u.created_at >= date('now','start of month')) AS month_cost,
        (SELECT COALESCE(SUM(cost_usd),0) FROM usage u WHERE u.workspace_id = w.id AND u.key_source = 'platform' AND u.created_at >= date('now','start of month')) AS platform_cost
       FROM workspaces w ORDER BY w.created_at DESC LIMIT 500`,
    );
    const users = one<{ n: number }>("SELECT COUNT(*) n FROM users")!.n;
    const active = workspaces.filter((w) => w.subscription_status === "active").length;
    const trialing = workspaces.filter((w) => w.subscription_status === "trialing").length;
    return { users, workspaces, counts: { active, trialing, total: workspaces.length } };
  });
}
