import type { FastifyInstance } from "fastify";
import { config } from "../config.js";
import { executeOp, inputSchema, listOps, toolName, fromToolName } from "../ops/registry.js";
import { requireCtx } from "./context.js";
import { HttpError } from "../util.js";

/**
 * MCP server (Streamable HTTP, stateless JSON responses). Point Claude, ChatGPT, Cursor or any MCP client at
 *   POST {BASE_URL}/mcp   with   Authorization: Bearer <API key from Settings → API & MCP>
 * Every operation in the OS is a tool. Risky tools go through the owner's approval policy.
 */
const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS = () => `This is ${config.brand.name}, the operating system for a small business. It holds the business's contacts, deals, invoices and quotes, inbox, content calendar, knowledge base, tasks and reports, and an AI team (a CEO with managers and workers) that does work.
Start with workspace_overview for context. Use knowledge_search before answering anything about the business.
To get bigger work done, give it to the team with jobs_create (the CEO plans and delegates) and check progress with jobs_get.
Sending emails or invoices, publishing and deleting may need the owner's approval: those tools return "awaiting_approval" with a question id; the owner decides in the app. Don't retry them.`;

type RpcReq = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: any };

export async function mcpRoutes(app: FastifyInstance) {
  app.get("/mcp", async (_req, reply) => reply.code(405).header("allow", "POST").send({ error: "Use POST for MCP requests (stateless Streamable HTTP)." }));
  app.delete("/mcp", async (_req, reply) => reply.code(405).send());

  app.post("/mcp", async (req, reply) => {
    let ctx: ReturnType<typeof requireCtx>;
    try {
      ctx = requireCtx(req, { allowApiKey: true, via: "mcp" });
      if (!ctx.auth.apiKey) throw new HttpError(401, "Use an API key (Settings → API & MCP) as a Bearer token.");
    } catch (e: any) {
      return reply
        .code(e?.status ?? 401)
        .header("www-authenticate", `Bearer realm="${config.brand.name}"`)
        .send({ jsonrpc: "2.0", id: null, error: { code: -32001, message: e?.message ?? "Unauthorized" } });
    }
    const body = req.body as RpcReq | RpcReq[];
    const batch = Array.isArray(body);
    const msgs = batch ? body : [body];
    const out: unknown[] = [];
    for (const m of msgs) {
      const res = await handle(m, ctx);
      if (res !== null) out.push(res);
    }
    if (!out.length) return reply.code(202).send();
    return reply.header("content-type", "application/json").send(batch ? out : out[0]);
  });
}

async function handle(m: RpcReq, ctx: ReturnType<typeof requireCtx>) {
  if (!m || m.jsonrpc !== "2.0" || typeof m.method !== "string") return { jsonrpc: "2.0", id: m?.id ?? null, error: { code: -32600, message: "Invalid request" } };
  const isNotification = m.id === undefined || m.id === null;
  const ok = (result: unknown) => (isNotification ? null : { jsonrpc: "2.0", id: m.id, result });
  const err = (code: number, message: string) => (isNotification ? null : { jsonrpc: "2.0", id: m.id, error: { code, message } });
  const writable = ctx.auth.apiKey?.scopes.includes("write");

  switch (m.method) {
    case "initialize": {
      const requested = m.params?.protocolVersion;
      return ok({
        protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: `${config.brand.name.toLowerCase().replace(/\s+/g, "-")}-os`, title: `${config.brand.name} OS`, version: "1.0.0" },
        instructions: INSTRUCTIONS(),
      });
    }
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    case "ping":
      return ok({});
    case "tools/list":
      return ok({
        tools: listOps()
          .filter((o) => (writable || o.access === "read") && o.name !== "questions.answer")
          .map((o) => ({
            name: toolName(o.name),
            title: o.title,
            description: `${o.description}${o.approval ? " Needs the owner's approval unless they set this kind of action to automatic." : ""}`,
            inputSchema: inputSchema(o),
            annotations: { readOnlyHint: o.access === "read", destructiveHint: o.approval === "delete_records", openWorldHint: o.name === "web.read_page" || o.approval === "send_email" },
          })),
      });
    case "tools/call": {
      const name = m.params?.name;
      const op = typeof name === "string" ? fromToolName(name) : undefined;
      if (!op) return err(-32602, `Unknown tool: ${name}`);
      if (op.access === "write" && !writable) return ok({ content: [{ type: "text", text: "This API key is read-only." }], isError: true });
      try {
        const result = await executeOp(op.name, m.params?.arguments ?? {}, ctx);
        const text = JSON.stringify(result ?? { ok: true }, null, 1);
        return ok({ content: [{ type: "text", text }], structuredContent: result && typeof result === "object" && !Array.isArray(result) ? result : { result } });
      } catch (e: any) {
        return ok({ content: [{ type: "text", text: e?.message ?? String(e) }], isError: true });
      }
    }
    case "resources/list":
      return ok({ resources: [] });
    case "prompts/list":
      return ok({ prompts: [] });
    default:
      return err(-32601, `Method not found: ${m.method}`);
  }
}
