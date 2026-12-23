/**
 * Open-licence skills from GitHub, bundled under vendor/skills/<collection>/ with each collection's
 * LICENSE and SOURCE.json. They're installed as built-in skills, keeping their source link and licence,
 * and listed in CREDITS.md. Text is kept as published, with a short Bureau note in front.
 */
import fs from "node:fs";
import path from "node:path";
import { insert, one, update } from "../db.js";
import { config } from "../config.js";
import { id, now } from "../util.js";

const AREA: Record<string, string> = {
  "cold-email": "sales", prospecting: "sales", "sales-enablement": "sales", pricing: "sales", offers: "sales", referrals: "sales",
  onboarding: "support", "churn-prevention": "support", "customer-research": "marketing",
};

function frontmatter(md: string): { meta: Record<string, string>; body: string } {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: md };
  const meta: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z_-]+):\s*(.*)$/);
    if (kv) meta[kv[1]] = kv[2].replace(/^["']|["']$/g, "").trim();
  }
  return { meta, body: m[2] };
}

const titleCase = (s: string) => s.replace(/-/g, " ").replace(/\b(seo|ai|cro|pr)\b/gi, (w) => w.toUpperCase()).replace(/^./, (c) => c.toUpperCase());

export interface LibrarySkill { slug: string; name: string; summary: string; area: string; source: string; source_url: string; license: string }

export function listLibrarySkills(): LibrarySkill[] {
  const root = config.skillsLibraryDir;
  if (!fs.existsSync(root)) return [];
  const out: LibrarySkill[] = [];
  for (const col of fs.readdirSync(root)) {
    const cdir = path.join(root, col);
    const srcFile = path.join(cdir, "SOURCE.json");
    if (!fs.existsSync(srcFile)) continue;
    const src = JSON.parse(fs.readFileSync(srcFile, "utf8"));
    for (const s of fs.readdirSync(cdir)) {
      const f = path.join(cdir, s, "SKILL.md");
      if (!fs.existsSync(f)) continue;
      const { meta } = frontmatter(fs.readFileSync(f, "utf8"));
      out.push({ slug: s, name: titleCase(meta.name || s), summary: (meta.description || "").slice(0, 400), area: AREA[s] ?? "marketing", source: `${src.name} by ${src.author}`, source_url: `${src.repo}/tree/main/skills/${s}`, license: src.license });
    }
  }
  return out;
}

export function seedLibrarySkills() {
  const root = config.skillsLibraryDir;
  let n = 0;
  for (const s of listLibrarySkills()) {
    const col = fs.readdirSync(root).find((c) => fs.existsSync(path.join(root, c, s.slug, "SKILL.md")))!;
    const { body } = frontmatter(fs.readFileSync(path.join(root, col, s.slug, "SKILL.md"), "utf8"));
    const instructions = `> Bureau note: this skill comes from ${s.source} (${s.license} licence, ${s.source_url}). Where it mentions a product-marketing context file or reference files, use the Company brief, ICPs and rules in Knowledge instead (search them with knowledge_search). Only ask the owner what the brief doesn't answer. Bureau's approval rules still apply to anything you send or publish.\n\n${body.trim()}`;
    let slug = s.slug;
    const clash = one<{ source: string | null }>("SELECT source FROM skills WHERE workspace_id IS NULL AND slug = ?", slug);
    if (clash && !clash.source) slug = `lib-${slug}`;
    const row = one<{ id: string; instructions: string; version: number }>("SELECT id, instructions, version FROM skills WHERE workspace_id IS NULL AND slug = ?", slug);
    if (!row) insert("skills", { id: id("skl"), workspace_id: null, slug, name: s.name, area: s.area, summary: s.summary, instructions, builtin: 1, source: s.source, source_url: s.source_url, license: s.license, created_at: now(), updated_at: now() });
    else if (row.instructions !== instructions) update("skills", row.id, { name: s.name, area: s.area, summary: s.summary, instructions, version: row.version + 1, source: s.source, source_url: s.source_url, license: s.license, updated_at: now() });
    n++;
  }
  return n;
}
