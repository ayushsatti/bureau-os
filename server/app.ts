import Fastify, { type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { ZodError } from "zod";
import { config } from "./config.js";
import { HttpError } from "./util.js";
import { authRoutes } from "./routes/auth.js";
import { apiRoutes } from "./routes/api.js";
import { localRoutes } from "./routes/local.js";
import { mcpRoutes } from "./routes/mcp.js";
import { billingRoutes, adminRoutes } from "./routes/billing.js";
import { docsRoutes } from "./routes/docs.js";
// operations register themselves on import
import "./ops/business.js";
import "./ops/local.js";
import "./agents/ops.js";
import "./content/library.js";

export async function buildApp(opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: true, bodyLimit: 5 * 1024 * 1024 });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  app.addHook("onSend", async (req, reply, payload) => {
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "strict-origin-when-cross-origin");
    if (!req.url.startsWith("/p/")) reply.header("x-frame-options", "DENY");
    return payload;
  });

  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof HttpError) return reply.code(err.status).send({ error: err.message, code: err.code });
    if (err instanceof ZodError) return reply.code(400).send({ error: err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "), code: "invalid_input" });
    if (err?.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: err.message, code: err.code ?? "error" });
    req.log.error(err);
    if (!config.isTest) console.error(err);
    return reply.code(500).send({ error: "Something went wrong on our side.", code: "internal" });
  });

  await app.register(authRoutes);
  await app.register(apiRoutes);
  await app.register(localRoutes);
  await app.register(mcpRoutes);
  await app.register(billingRoutes);
  await app.register(adminRoutes);
  await app.register(docsRoutes);

  // the built web app (production)
  const webDir = path.resolve(process.env.WEB_DIR || path.join(process.cwd(), "dist/web"));
  if (fs.existsSync(path.join(webDir, "index.html"))) {
    await app.register(fastifyStatic, { root: webDir, wildcard: false, index: false, maxAge: "1h", setHeaders: (res, file) => {
      if (/\/assets\//.test(file)) res.header("cache-control", "public, max-age=31536000, immutable");
    } });
    const indexHtml = () => fs.readFileSync(path.join(webDir, "index.html"), "utf8");
    app.setNotFoundHandler((req, reply) => {
      if (req.method !== "GET" || /^\/(api|auth|mcp)\b/.test(req.url)) return reply.code(404).send({ error: "Not found", code: "not_found" });
      // The desktop app has no accounts: the landing and sign-in pages go straight to the chat.
      if (config.local.enabled && !/^\/(p|assets)\//.test(req.url) && !/\.[a-z0-9]+(\?.*)?$/i.test(req.url)) {
        // Only the desktop window holds this launch's secret; any other browser gets a short note instead of a sign-in loop.
        const t = String((req as any).cookies?.blocal ?? "");
        const ok = !!config.local.token && t.length === config.local.token.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(config.local.token));
        if (!ok) return reply.code(403).type("text/html").send(`<!doctype html><meta charset="utf-8"><title>Bureau</title><body style="font-family:system-ui;background:#E4E4E0;color:#231E1E;display:grid;place-items:center;height:100vh;margin:0"><div style="max-width:420px;text-align:center"><h1 style="font-size:22px">Open Bureau from its icon</h1><p>This Bureau runs privately inside the desktop app on this computer. Double-click the Bureau shortcut to use it.</p></div>`);
        if (/^\/(|login|signup|forgot|reset)(\?.*)?$/.test(req.url)) return reply.redirect("/app");
      }
      const file = path.join(webDir, decodeURIComponent(req.url.split("?")[0]));
      if (file.startsWith(webDir) && fs.existsSync(file) && fs.statSync(file).isFile()) return reply.sendFile(path.relative(webDir, file));
      return reply.type("text/html").header("cache-control", "no-cache").send(indexHtml());
    });
  } else {
    app.setNotFoundHandler((req, reply) => reply.code(404).send({ error: "Not found", code: "not_found" }));
  }
  return app;
}
