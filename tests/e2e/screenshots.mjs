// Real-browser check: opens every screen on desktop and phone sizes and saves screenshots.
// Needs a running server and Playwright's Chromium:  npx playwright install chromium
// Usage: node tests/e2e/screenshots.mjs http://localhost:8080 you@example.com yourpassword
import { chromium } from "playwright";
import fs from "node:fs";

const [base = "http://localhost:8080", email, password] = process.argv.slice(2);
if (!email || !password) { console.error("Usage: node tests/e2e/screenshots.mjs <base-url> <email> <password>"); process.exit(1); }
const routes = ["/app", "/app/team", "/app/questions", "/app/work", "/app/reports", "/app/clients", "/app/money", "/app/inbox", "/app/content", "/app/knowledge", "/app/skills", "/app/usage", "/app/settings/business", "/app/settings/ai", "/app/settings/developers"];
fs.mkdirSync("screenshots", { recursive: true });
const browser = await chromium.launch();
for (const [name, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "/", { waitUntil: "networkidle" });
  await page.screenshot({ path: `screenshots/${name}-landing.png`, fullPage: true });
  await page.goto(base + "/login");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button:has-text("Sign in")');
  await page.waitForURL(/\/app/);
  for (const r of routes) {
    await page.goto(base + r, { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `screenshots/${name}${r.replace(/\//g, "-")}.png`, fullPage: true });
    console.log(`${name} ${r}`);
  }
  if (errors.length) console.log(`${name}: page errors:\n  ${errors.join("\n  ")}`);
  await page.close();
}
await browser.close();
console.log("Screenshots saved in ./screenshots");
