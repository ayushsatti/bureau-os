import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { cliComplete } from "./local-cli.js";

/**
 * Model providers for the built-in agents. Transcripts are stored in Anthropic's content-block shape
 * (text / tool_use / tool_result, plus any provider blocks such as thinking, passed back unchanged).
 * The OpenAI adapter converts to and from the Responses API.
 */

export type ProviderId = "anthropic" | "openai" | "claude-code" | "codex" | "mock";
export type Block = { type: string; [k: string]: any };
export interface Msg {
  role: "user" | "assistant";
  content: Block[];
}
export interface ToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}
export interface CompletionRequest {
  provider: ProviderId;
  model: string;
  effort: "low" | "medium" | "high";
  apiKey: string;
  system: string;
  messages: Msg[];
  tools: ToolDef[];
  webSearch?: boolean;
  maxTokens?: number;
}
export interface CompletionResult {
  content: Block[];
  stopReason: "end_turn" | "tool_use" | "max_tokens" | "refusal" | "pause_turn" | "other";
  usage: { input: number; output: number; cacheRead: number };
  model: string;
}

export const MODELS: Record<"anthropic" | "openai", { id: string; label: string; tier: string; input: number; output: number; cacheRead?: number }[]> = {
  anthropic: [
    { id: "claude-opus-5-6", label: "Claude Opus 5.6", tier: "Best for managing and planning", input: 4, output: 20, cacheRead: 0.2 },
    { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", tier: "Fast and capable", input: 2, output: 10, cacheRead: 0.1 },
    { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", tier: "Cheapest, for simple jobs", input: 0.1, output: 0.5, cacheRead: 0.01 },
    { id: "claude-fable-5-2", label: "Claude Fable 5.2", tier: "Most capable, most expensive", input: 8, output: 40, cacheRead: 0.2 },
  ],
  openai: [
    { id: "gpt-6.3-astra", label: "GPT-6.3 Astra", tier: "Most capable", input: 8, output: 40 },
    { id: "gpt-6.2-sol", label: "GPT-6.2 Sol", tier: "Balanced", input: 2, output: 10 },
    { id: "gpt-6.1-terra", label: "GPT-6.1 Terra", tier: "Fast", input: 1, output: 5 },
    { id: "gpt-6-luna", label: "GPT-6 Luna", tier: "Cheapest", input: 0.1, output: 0.5 },
  ],
};
export const DEFAULT_MODEL: Record<Exclude<ProviderId, "mock">, string> = { anthropic: "claude-opus-5-6", openai: "gpt-6.2-sol", "claude-code": "default", codex: "default" };

/** Estimated cost in USD. Unknown models are priced at 0 and flagged in the usage sheet. */
export function estimateCost(provider: string, model: string, u: { input: number; output: number; cacheRead: number }) {
  const m = (MODELS as any)[provider]?.find((x: any) => x.id === model);
  if (!m) return 0;
  const uncached = Math.max(0, u.input - u.cacheRead);
  return (uncached * m.input + u.cacheRead * (m.cacheRead ?? m.input) + u.output * m.output) / 1_000_000;
}

export class ProviderError extends Error {
  constructor(message: string, public retryable = false) {
    super(message);
  }
}

// ---------------------------------------------------------------- Anthropic
const FALLBACK_MODELS = /^claude-(opus|sonnet)-5-[56]$|^claude-fable-5-2$/;

async function anthropicComplete(req: CompletionRequest): Promise<CompletionResult> {
  const client = new Anthropic({ apiKey: req.apiKey, maxRetries: 2, timeout: 10 * 60 * 1000 });
  const tools: any[] = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
  if (req.webSearch) tools.push({ type: "web_search_20260318", name: "web_search", max_uses: 5 });
  const params: any = {
    model: req.model,
    max_tokens: req.maxTokens ?? 16000,
    system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
    messages: req.messages,
    tools,
    output_config: { effort: req.effort },
  };
  // Server-side fallback keeps a job going if a model declines a harmless request.
  if (FALLBACK_MODELS.test(req.model)) {
    params.betas = ["server-side-fallback-2026-07-01"];
    params.fallbacks = "default";
  }
  let res: any;
  try {
    res = await (client.beta.messages.create as any)(params);
  } catch (e: any) {
    const status = e?.status as number | undefined;
    if (status === 401) throw new ProviderError("The Anthropic API key was rejected. Check it in Settings → AI models.");
    if (status === 429 || (status && status >= 500)) throw new ProviderError(`Anthropic is busy (${status}). The job will retry.`, true);
    throw new ProviderError(`Anthropic error: ${e?.message ?? e}`);
  }
  const stop = res.stop_reason as string;
  return {
    content: res.content as Block[],
    stopReason: (["end_turn", "tool_use", "max_tokens", "refusal", "pause_turn"].includes(stop) ? stop : stop === "stop_sequence" ? "end_turn" : "other") as CompletionResult["stopReason"],
    usage: {
      input: (res.usage?.input_tokens ?? 0) + (res.usage?.cache_read_input_tokens ?? 0) + (res.usage?.cache_creation_input_tokens ?? 0),
      output: res.usage?.output_tokens ?? 0,
      cacheRead: res.usage?.cache_read_input_tokens ?? 0,
    },
    model: res.model ?? req.model,
  };
}

// ---------------------------------------------------------------- OpenAI (Responses API)
function toOpenAIInput(messages: Msg[]): any[] {
  const items: any[] = [];
  for (const m of messages) {
    for (const b of m.content) {
      if (b.type === "text" && b.text) items.push({ role: m.role, content: b.text });
      else if (b.type === "tool_use") items.push({ type: "function_call", call_id: b.id, name: b.name, arguments: JSON.stringify(b.input ?? {}) });
      else if (b.type === "tool_result")
        items.push({ type: "function_call_output", call_id: b.tool_use_id, output: typeof b.content === "string" ? b.content : JSON.stringify(b.content) });
      // provider-specific blocks (thinking, fallback, server tools) are not sent to OpenAI
    }
  }
  return items;
}

async function openaiComplete(req: CompletionRequest): Promise<CompletionResult> {
  const client = new OpenAI({ apiKey: req.apiKey, maxRetries: 2, timeout: 10 * 60 * 1000 });
  const tools: any[] = req.tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.input_schema, strict: false }));
  if (req.webSearch) tools.push({ type: "web_search" });
  let res: any;
  try {
    res = await (client.responses.create as any)({
      model: req.model,
      instructions: req.system,
      input: toOpenAIInput(req.messages),
      tools,
      store: false,
      reasoning: { effort: req.effort },
      max_output_tokens: req.maxTokens ?? 16000,
    });
  } catch (e: any) {
    const status = e?.status as number | undefined;
    if (status === 401) throw new ProviderError("The OpenAI API key was rejected. Check it in Settings → AI models.");
    if (status === 429 || (status && status >= 500)) throw new ProviderError(`OpenAI is busy (${status}). The job will retry.`, true);
    throw new ProviderError(`OpenAI error: ${e?.message ?? e}`);
  }
  const content: Block[] = [];
  for (const item of res.output ?? []) {
    if (item.type === "message") {
      const text = (item.content ?? []).filter((c: any) => c.type === "output_text").map((c: any) => c.text).join("");
      if (text) content.push({ type: "text", text });
    } else if (item.type === "function_call") {
      let input: unknown = {};
      try {
        input = JSON.parse(item.arguments || "{}");
      } catch {
        input = { _raw: item.arguments };
      }
      content.push({ type: "tool_use", id: item.call_id, name: item.name, input });
    }
  }
  const hasTools = content.some((b) => b.type === "tool_use");
  const incomplete = res.status === "incomplete";
  return {
    content,
    stopReason: hasTools ? "tool_use" : incomplete ? "max_tokens" : "end_turn",
    usage: { input: res.usage?.input_tokens ?? 0, output: res.usage?.output_tokens ?? 0, cacheRead: res.usage?.input_tokens_details?.cached_tokens ?? 0 },
    model: res.model ?? req.model,
  };
}

// ---------------------------------------------------------------- Mock (tests only)
type MockFn = (req: CompletionRequest) => CompletionResult | Promise<CompletionResult>;
let mockFn: MockFn | null = null;
export function setMockProvider(fn: MockFn | null) {
  mockFn = fn;
}

export async function complete(req: CompletionRequest): Promise<CompletionResult> {
  if (req.provider === "mock") {
    if (!mockFn) throw new ProviderError("Mock provider not set");
    return mockFn(req);
  }
  if (req.provider === "openai") return openaiComplete(req);
  if (req.provider === "claude-code" || req.provider === "codex") return cliComplete(req);
  return anthropicComplete(req);
}

/** Lightweight key check used when the owner saves a key. */
export async function testKey(provider: "anthropic" | "openai", apiKey: string): Promise<{ ok: boolean; message: string }> {
  try {
    if (provider === "anthropic") {
      const c = new Anthropic({ apiKey, maxRetries: 0, timeout: 20000 });
      await c.models.list({ limit: 1 } as any);
    } else {
      const c = new OpenAI({ apiKey, maxRetries: 0, timeout: 20000 });
      await c.models.list();
    }
    return { ok: true, message: "Key works." };
  } catch (e: any) {
    if (e?.status === 401 || e?.status === 403) return { ok: false, message: "That key was rejected." };
    return { ok: false, message: `Couldn't check the key right now (${e?.message ?? e}).` };
  }
}
