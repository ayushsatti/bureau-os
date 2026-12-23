// Renders each preview screen in jsdom from the preview bundle (no server) and reports errors.
import { JSDOM, VirtualConsole } from "jsdom";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";


const result = await build({ write: false,
  entryPoints: ["preview/src/entry.ts"], bundle: true, format: "iife",  jsx: "automatic", logLevel: "error",
  loader: { ".css": "empty", ".woff2": "empty", ".woff": "empty" }, define: { "process.env.NODE_ENV": '"development"' },
  alias: { "react-router-dom": path.resolve("preview/src/router.tsx") },
  plugins: [{ name: "nav", setup(b) { b.onLoad({ filter: /web\/src\/.*\.tsx?$/ }, (a) => ({ contents: fs.readFileSync(a.path, "utf8").replace(/location\.href = ([^;]+);/g, "(window as any).__previewNav($1);"), loader: a.path.endsWith("x") ? "tsx" : "ts" })); } }],
});
const code = result.outputFiles[0].text;
const fx = JSON.parse(fs.readFileSync("preview/fixtures.json", "utf8"));
const doc = fx["/api/v1/documents?limit=100"][0];
const convs = fx["/api/app/conversations"];
const cmdConv = convs.find((c) => /\/rule|\/run|\/tasks/.test(c.last_message ?? "")) ?? convs[0];
const routes = { "/app/onboarding?step=1": "Connect your AI", "/app/onboarding?step=2": "Tell it about your company", "/app": "get done", [`/app?c=${cmdConv.id}`]: "Backups checked", "/app/company": "Clinic owners", "/app/team": "Iris", "/app/work": "Plan next week", "/app/questions": "spring campaign", "/app/reports": "Deposits", [`/app/reports/${doc.id}`]: "$2,110", "/app/clients": "Showroom refresh", "/app/money": "INV-S00", "/app/inbox": "Mei Tanaka", "/app/content": "Content", "/app/knowledge": "Price list", "/app/tasks": "Arjun", "/app/skills": "Chase", "/app/usage": "", "/app/settings/business": "Northlight", "/app/settings/ai": "Claude Code", "/app/settings/approvals": "", "/app/settings/email": "", "/app/settings/developers": "/mcp", "/app/settings/account": "" };
let fails = 0;
for (const [route, want] of Object.entries(routes)) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => errors.push(String(e?.message ?? e)));
  vc.on("error", (...a) => { const s = a.map(String).join(" "); if (!/Warning:|act\(|not wrapped|DevTools/.test(s)) errors.push(s); });
  const dom = new JSDOM(`<!doctype html><html><body><div id="root"></div></body></html>`, { url: "https://preview.local/", runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  w.fetch = async () => { throw new Error("no network in preview"); };
  w.Response = Response;
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.scrollTo = () => {};
  w.ResizeObserver = class { observe() {} disconnect() {} };
  w.__previewStart = route;
  try { w.eval(code); } catch (e) { errors.push("eval: " + e.message); }
  await new Promise((r) => setTimeout(r, 1500));
  const text = w.document.getElementById("root")?.textContent || "";
  const ok = !errors.length && text.trim().length > 40 && (!want || text.includes(want));
  if (!ok) fails++;
  console.log(ok ? "ok  " : "FAIL", route, ok ? "" : JSON.stringify({ errors: errors.slice(0, 3), text: text.slice(0, 160) }));
  w.close();
}
console.log(fails ? `${fails} failed` : "all screens rendered");
