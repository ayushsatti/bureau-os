import { z } from "zod";
import { insert, one, parseJson } from "../db.js";
import { id, now, HttpError, forbidden } from "../util.js";
import { emit, logActivity, type Actor } from "../services/events.js";

/**
 * Operations are the single source of truth for everything the OS can do.
 * Each operation is exposed, from the same definition, as:
 *   - a REST endpoint (/api/v1/...)
 *   - an MCP tool (/mcp)
 *   - a tool the built-in agents can call
 * Risky operations (sending, publishing, deleting) go through the approval policy.
 */

export type Role = "owner" | "admin" | "member" | "viewer";
export type Via = "ui" | "api" | "mcp" | "agent";
export type ApprovalCategory = "send_email" | "send_invoice" | "publish_content" | "delete_records" | "run_commands";

export const APPROVAL_CATEGORIES: Record<ApprovalCategory, string> = {
  send_email: "Send an email to anyone outside the business",
  send_invoice: "Send an invoice or quote to a client",
  publish_content: "Mark content as published or scheduled",
  delete_records: "Delete records (contacts, deals, invoices, notes)",
  run_commands: "Run a command on this computer",
};

export interface OpContext {
  workspaceId: string;
  actor: Actor;
  role: Role;
  via: Via;
  agentId?: string;
  jobId?: string;
  /** Set when an owner approves a pending action, so the policy is not applied twice. */
  approved?: boolean;
}

export interface Op<I = any> {
  name: string;
  title: string;
  description: string;
  area: string;
  input: z.ZodType<I>;
  access: "read" | "write";
  approval?: ApprovalCategory;
  rest?: { method: "GET" | "POST" | "PATCH" | "DELETE"; path: string };
  /** Hidden from agents (still available to REST/MCP). */
  agent?: boolean;
  handler: (input: I, ctx: OpContext) => unknown | Promise<unknown>;
}

const registry = new Map<string, Op>();

export function defineOp<S extends z.ZodType>(op: Omit<Op<z.infer<S>>, "input"> & { input: S }): Op<z.infer<S>> {
  if (registry.has(op.name)) throw new Error(`Duplicate op ${op.name}`);
  registry.set(op.name, op as Op);
  return op as Op<z.infer<S>>;
}

export const listOps = () => [...registry.values()];
export const getOp = (name: string) => registry.get(name);
export const toolName = (opName: string) => opName.replace(/\./g, "_");
export const fromToolName = (tool: string) => [...registry.values()].find((o) => toolName(o.name) === tool);

/** JSON Schema for an op's input (for MCP, agents and OpenAPI). */
export function inputSchema(op: Op): Record<string, unknown> {
  const schema = z.toJSONSchema(op.input, { target: "draft-7", unrepresentable: "any" }) as Record<string, unknown>;
  delete schema.$schema;
  if (schema.type !== "object") return { type: "object", properties: {}, additionalProperties: true };
  return schema;
}

export function approvalMode(workspaceId: string, cat: ApprovalCategory): "ask" | "auto" {
  const ws = one<{ settings: string }>("SELECT settings FROM workspaces WHERE id = ?", workspaceId);
  const settings = parseJson<{ approvals?: Partial<Record<ApprovalCategory, "ask" | "auto">> }>(ws?.settings, {});
  return settings.approvals?.[cat] ?? "ask";
}

export interface PendingApproval {
  status: "awaiting_approval";
  question_id: string;
  message: string;
}

/** Run an operation with validation, role checks and the approval policy. */
export async function executeOp(name: string, rawInput: unknown, ctx: OpContext): Promise<unknown> {
  const op = registry.get(name);
  if (!op) throw new HttpError(404, `Unknown operation ${name}`, "unknown_op");
  if (op.access === "write" && ctx.role === "viewer") throw forbidden("Viewers can look but not change things.");
  const parsed = op.input.safeParse(rawInput ?? {});
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
    throw new HttpError(400, `Invalid input for ${name}: ${msg}`, "invalid_input");
  }
  const input = parsed.data;

  if (op.approval && ctx.via !== "ui" && !ctx.approved && approvalMode(ctx.workspaceId, op.approval) === "ask") {
    return requestApproval(op, input, ctx);
  }
  const result = await op.handler(input, ctx);
  if (op.access === "write") {
    emit(ctx.workspaceId, "record.changed", { op: name });
  }
  return result;
}

function describeAction(op: Op, input: any): { title: string; body: string } {
  const to = input?.to ?? input?.to_email ?? "";
  switch (op.approval) {
    case "send_email":
      return { title: `Send email${to ? ` to ${to}` : ""}?`, body: [input?.subject ? `Subject: ${input.subject}` : "", input?.body ?? input?.message ?? ""].filter(Boolean).join("\n\n") };
    case "send_invoice":
      return { title: `Send this ${input?.kind ?? "invoice"} to the client?`, body: input?.message ?? "" };
    case "publish_content":
      return { title: "Publish this content?", body: input?.note ?? "" };
    case "run_commands":
      return { title: "Run this command on your computer?", body: `\`\`\`\n${input?.command ?? ""}\n\`\`\`${input?.cwd ? `\nIn: ${input.cwd}` : ""}${input?.why ? `\n\nWhy: ${input.why}` : ""}` };
    case "delete_records":
      return { title: `Delete ${op.area} record?`, body: `This removes ${input?.id ?? "the record"} for good.` };
    default:
      return { title: op.title, body: "" };
  }
}

function requestApproval(op: Op, input: unknown, ctx: OpContext): PendingApproval {
  const qid = id("q");
  const { title, body } = describeAction(op, input);
  insert("questions", {
    id: qid,
    workspace_id: ctx.workspaceId,
    job_id: ctx.jobId ?? null,
    agent_id: ctx.agentId ?? null,
    kind: "approval",
    title,
    body,
    options: [
      { id: "approve", label: "Approve", style: "primary" },
      { id: "decline", label: "Decline" },
    ],
    action: { op: op.name, input, requested_via: ctx.via, actor: ctx.actor },
    status: "open",
    created_at: now(),
  });
  logActivity(ctx.workspaceId, ctx.actor, "approval.requested", { type: "question", id: qid }, { op: op.name });
  emit(ctx.workspaceId, "question.created", { id: qid });
  return {
    status: "awaiting_approval",
    question_id: qid,
    message: "Waiting for the owner's approval. It will run automatically if they approve. Do not retry.",
  };
}
