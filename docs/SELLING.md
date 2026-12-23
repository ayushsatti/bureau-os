# Selling it

## Your brand

- Server-wide: `APP_NAME`, `APP_TAGLINE`, `SUPPORT_EMAIL` in `.env`. Replace `web/public/icon.svg`, `icon-192.png`, `icon-512.png`, and the "Bureau" text in `web/src/pages/Landing.tsx`, `web/src/pages/Auth.tsx` and `web/index.html`, then rebuild.
- Each customer gets their own app name, initials and colour during onboarding (Settings → Business), which shows in their sidebar, invoices and client pages.

## Two ways to sell

1. **Hosted (SaaS)**: you run one server, customers sign up, Stripe bills them. Set `BILLING_ENABLED=true`.
   - Decide whether AI is included. If you set `ANTHROPIC_API_KEY`/`OPENAI_API_KEY`, customers without their own key use yours and you pay the provider; the Admin page shows each customer's AI cost (and how much ran on your keys), and every workspace has a monthly budget (default $50) you can adjust.
   - Or require customers to bring their own key (leave the server keys empty). Simpler and no AI cost risk for you.
2. **Done-for-you installs**: deploy a private copy per client (e.g. for agency clients) with `BILLING_ENABLED=false`, `SIGNUP_OPEN=false`, and invite their team.

## Stripe setup

1. In Stripe, create a product per plan (Starter, Growth, Scale) with a monthly recurring price. Copy each price id into `STRIPE_PRICE_STARTER` / `_GROWTH` / `_SCALE`.
2. Set `PLAN_LABEL_*` to the prices you show on the pricing page.
3. Add a webhook endpoint `https://app.yourdomain.com/api/billing/webhook` with events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`. Copy its signing secret to `STRIPE_WEBHOOK_SECRET`.
4. Turn on the customer portal in Stripe (Settings → Billing → Customer portal).
5. `TRIAL_DAYS` sets the free trial (no card needed). After the trial, a workspace without an active subscription becomes read-only until the owner picks a plan.

## Pricing suggestion

Loya OS charges $97/month plus the customer's own $20 to $200 Claude plan, for one person on one computer. A clear position for you: Growth at or under $99 with team seats, the CRM/invoices/content built in, and no laptop that has to stay on. The default labels are $49 / $99 / $249; change them to whatever you decide.

## Before you sell: things only you can do

- **Terms, privacy policy, refund policy**: not included. Have them written for your business and jurisdiction, and link them from the landing page footer.
- The included writing samples are fictional. Check permissions before adding customer work or third-party material.
- **AI provider terms**: customers' data is sent to Anthropic or OpenAI when the team works on it. Say so in your privacy policy.
- **Sign in with Claude / ChatGPT**: the provider reviews and approves your app (see `docs/SIGN-IN.md`).
- **Name**: "Bureau" is a placeholder. Check that your final name is free to use.
