import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { all, db, one } from "../db.js";
import { config } from "../config.js";
import { defineOp } from "../ops/registry.js";
import { truncate } from "../util.js";

/**
 * The built-in content library: the content creation skill (SKILL.md, playbooks and original examples)
 * ships inside the product. Examples are indexed in SQLite FTS5 so the marketing agents can search them.
 */

const dir = () => config.contentLibraryDir;

export function libraryAvailable() {
  return fs.existsSync(path.join(dir(), "SKILL.md"));
}

export function skillInstructions(): string {
  const file = path.join(dir(), "SKILL.md");
  if (!fs.existsSync(file)) return "";
  return fs
    .readFileSync(file, "utf8")
    .replace(/^---[\s\S]*?---\s*/, "")
    // the agent uses tools rather than the CLI script
    .replace(/`python3 scripts\/find_examples\.py[^`]*`/g, "the content_search_examples tool")
    .replace(/scripts\/find_examples\.py/g, "the content_search_examples tool");
}

/** Playbooks are the markdown files under references/ (core/*, patterns/*). */
export function listPlaybooks(): { name: string; title: string; chars: number }[] {
  const root = path.join(dir(), "references");
  if (!fs.existsSync(root)) return [];
  const out: { name: string; title: string; chars: number }[] = [];
  const walk = (d: string) => {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (f.endsWith(".md")) {
        const text = fs.readFileSync(p, "utf8");
        const title = text.match(/^#\s+(.+)$/m)?.[1] ?? f;
        out.push({ name: path.relative(root, p).replace(/\\/g, "/").replace(/\.md$/, ""), title, chars: text.length });
      }
    }
  };
  walk(root);
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function readPlaybook(name: string, offset = 0): { name: string; text: string; next_offset: number | null; total_chars: number } {
  const root = path.join(dir(), "references");
  const safe = name.replace(/\.md$/, "").replace(/\.\.+/g, "").replace(/^\/+/, "");
  const file = path.join(root, `${safe}.md`);
  if (!file.startsWith(root) || !fs.existsSync(file)) throw new Error(`No playbook called ${name}. Use content_playbooks to list them.`);
  const text = fs.readFileSync(file, "utf8");
  const CHUNK = 24000;
  const part = text.slice(offset, offset + CHUNK);
  return { name: safe, text: part, next_offset: offset + CHUNK < text.length ? offset + CHUNK : null, total_chars: text.length };
}

/** Import the JSONL example library into SQLite (idempotent; re-imports when the library changes). */
export function importLibrary(force = false): { imported: number; skipped: boolean } {
  const exDir = path.join(dir(), "references", "examples");
  if (!fs.existsSync(exDir)) return { imported: 0, skipped: true };
  const files = fs.readdirSync(exDir).filter((f) => f.endsWith(".jsonl"));
  const signature = files.map((f) => `${f}:${fs.statSync(path.join(exDir, f)).size}`).join("|");
  const prev = one<{ value: string }>("SELECT value FROM kv WHERE key = 'content_library_signature'");
  const count = one<{ n: number }>("SELECT COUNT(*) n FROM content_examples")!.n;
  if (!force && prev?.value === signature && count > 0) return { imported: count, skipped: true };

  const d = db();
  const ins = d.prepare(
    `INSERT INTO content_examples (id, library, platform, format, hook_type, author, handle, source_url, hook, text, structure, techniques, why, tone, niche)
     VALUES (@id, @library, @platform, @format, @hook_type, @author, @handle, @source_url, @hook, @text, @structure, @techniques, @why, @tone, @niche)`,
  );
  let n = 0;
  d.transaction(() => {
    d.exec("DELETE FROM content_examples; INSERT INTO content_examples_fts(content_examples_fts) VALUES('delete-all');");
    for (const f of files) {
      const library = f.replace(/\.jsonl$/, "");
      for (const line of fs.readFileSync(path.join(exDir, f), "utf8").split("\n")) {
        if (!line.trim()) continue;
        let r: any;
        try {
          r = JSON.parse(line);
        } catch {
          continue;
        }
        ins.run({
          id: r.id ?? null,
          library,
          platform: r.platform ?? null,
          format: r.format ?? null,
          hook_type: r.hook_type ?? null,
          author: r.author ?? null,
          handle: r.handle ?? null,
          source_url: r.source_url ?? null,
          hook: r.hook ?? null,
          text: r.text ?? "",
          structure: r.structure ?? null,
          techniques: Array.isArray(r.techniques) ? r.techniques.join(", ") : (r.techniques ?? null),
          why: r.why_it_works ?? null,
          tone: r.tone ?? null,
          niche: r.niche ?? null,
        });
        n++;
      }
    }
    d.exec("INSERT INTO content_examples_fts(content_examples_fts) VALUES('rebuild');");
    d.prepare("INSERT INTO kv (key, value) VALUES ('content_library_signature', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(signature);
  })();
  return { imported: n, skipped: false };
}

export function searchExamples(opts: { query?: string; platform?: string; format?: string; hook_type?: string; library?: string; annotated_only?: boolean; limit?: number }) {
  const where: string[] = [];
  const params: unknown[] = [];
  let from = "content_examples e";
  let order = "CASE WHEN e.why IS NULL THEN 1 ELSE 0 END, e.rowid";
  if (opts.query) {
    const fts = opts.query.replace(/["'()*:^-]/g, " ").split(/\s+/).filter((w) => w.length > 1).map((w) => `"${w}"`).join(" OR ");
    if (fts) {
      from = "content_examples_fts f JOIN content_examples e ON e.rowid = f.rowid";
      where.push("content_examples_fts MATCH ?");
      params.push(fts);
      order = "CASE WHEN e.why IS NULL THEN 1 ELSE 0 END, rank";
    }
  }
  if (opts.platform) (where.push("e.platform = ?"), params.push(opts.platform));
  if (opts.format) (where.push("e.format = ?"), params.push(opts.format));
  if (opts.hook_type) (where.push("e.hook_type = ?"), params.push(opts.hook_type));
  if (opts.library) (where.push("e.library = ?"), params.push(opts.library));
  if (opts.annotated_only) where.push("e.why IS NOT NULL");
  const rows = all<any>(
    `SELECT e.id, e.library, e.platform, e.format, e.hook_type, e.author, e.source_url, e.hook, e.text, e.structure, e.techniques, e.why, e.tone, e.niche FROM ${from} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY ${order} LIMIT ?`,
    ...params,
    Math.min(opts.limit ?? 8, 25),
  );
  return rows.map((r) => ({ ...r, text: truncate(r.text, 1500) }));
}

export function libraryStats() {
  const total = one<{ n: number }>("SELECT COUNT(*) n FROM content_examples")!.n;
  const byLibrary = all<{ library: string; n: number }>("SELECT library, COUNT(*) n FROM content_examples GROUP BY library ORDER BY n DESC");
  const hookTypes = all<{ hook_type: string; n: number }>("SELECT hook_type, COUNT(*) n FROM content_examples WHERE hook_type IS NOT NULL GROUP BY hook_type ORDER BY n DESC");
  return { total, by_library: byLibrary, hook_types: hookTypes, playbooks: listPlaybooks().length };
}

// ---------------------------------------------------------------- ops
defineOp({
  name: "content.search_examples",
  title: "Search the content library",
  description:
    "Search illustrative copy by topic or structure. If nothing matches, continue from the company brief and the format playbook. Filter by library (x-tweets, x-threads-replies, linkedin, instagram-threads-captions, short-video, youtube-long-form, blog-newsletter-email, ads-copy-taglines, ads-modern-landing-pages, agency-brand-voice, reddit-top-titles), platform, format or hook_type (contrarian, curiosity_gap, number_list, story_open, bold_claim, question, how_to, confession, data_stat, pattern_interrupt, warning, before_after, social_proof, callout, metaphor, timely, humor, quote, direct_benefit).",
  area: "marketing",
  access: "read",
  input: z.object({
    query: z.string().optional().describe("Topic or words to match, e.g. 'pricing', 'bakery', 'first client'"),
    library: z.string().optional(),
    platform: z.string().optional(),
    format: z.string().optional(),
    hook_type: z.string().optional(),
    annotated_only: z.boolean().optional().describe("Only examples with a note on why they work"),
    limit: z.number().int().min(1).max(25).optional(),
  }),
  rest: { method: "GET", path: "/content/library/search" },
  handler: (i) => ({ examples: searchExamples(i), reminder: "Copy mechanisms, never sentences. Library text belongs to its authors." }),
});
defineOp({
  name: "content.playbooks",
  title: "List content playbooks",
  description: "List the content playbooks (hooks, story frameworks, anti-AI-voice checklist, format guides and worked examples).",
  area: "marketing",
  access: "read",
  input: z.object({}),
  rest: { method: "GET", path: "/content/library/playbooks" },
  handler: () => ({ playbooks: listPlaybooks(), stats: libraryStats() }),
});
defineOp({
  name: "content.read_playbook",
  title: "Read a content playbook",
  description: "Read one playbook, e.g. core/hooks, core/voice-and-anti-slop, patterns/linkedin, patterns/short-video, patterns/instagram-threads-captions. Long files come in parts: pass next_offset to continue.",
  area: "marketing",
  access: "read",
  input: z.object({ name: z.string(), offset: z.number().int().min(0).optional() }),
  rest: { method: "GET", path: "/content/library/playbooks/read" },
  handler: ({ name, offset }) => readPlaybook(name, offset ?? 0),
});
