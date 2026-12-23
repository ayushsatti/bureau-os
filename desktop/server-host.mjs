// Starts Bureau's own server inside the desktop app, on this computer only.
// Kept free of Electron imports so it can be tested with plain Node.
import net from "node:net";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { pathToFileURL } from "node:url";

const PREFERRED_PORT = 47321; // fixed, so sign-in redirect addresses stay the same between launches

function portFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer().once("error", () => resolve(false)).once("listening", () => s.close(() => resolve(true)));
    s.listen(port, "127.0.0.1");
  });
}
async function pickPort() {
  if (await portFree(PREFERRED_PORT)) return PREFERRED_PORT;
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}
async function waitForHealth(url, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(`${url}/healthz`);
      if (r.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Bureau's local server did not start in time.");
}

/**
 * @param {{ appRoot: string, dataDir: string, localToken?: string, workDir?: string }} opts
 *   appRoot holds dist/ and vendor/; dataDir is the user's private folder.
 *   localToken switches on local mode: no accounts, the window proves it is the owner with this per-launch secret.
 * @returns {Promise<{ url: string, port: number, workDir: string | null }>}
 */
export async function startLocalServer({ appRoot, dataDir, localToken, workDir }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const work = localToken ? workDir || path.join(os.homedir(), "Bureau") : null;
  if (work) fs.mkdirSync(work, { recursive: true });
  const port = await pickPort();
  const url = `http://127.0.0.1:${port}`;
  Object.assign(process.env, {
    NODE_ENV: "production",
    BUREAU_DESKTOP: "1",
    HOST: "127.0.0.1",
    PORT: String(port),
    BASE_URL: url,
    DATA_DIR: dataDir,
    WEB_DIR: path.join(appRoot, "dist", "web"),
    CONTENT_LIBRARY_DIR: path.join(appRoot, "vendor", "content-creation"),
    SKILLS_LIBRARY_DIR: path.join(appRoot, "vendor", "skills"),
    ...(localToken ? { BUREAU_LOCAL: "1", LOCAL_TOKEN: localToken, BUREAU_WORKDIR: work } : {}),
  });
  // Optional settings (API keys for the whole computer, SMTP, sign-in apps) go in <dataDir>/bureau.env
  const envFile = path.join(dataDir, "bureau.env");
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !["HOST", "PORT", "BASE_URL", "DATA_DIR", "WEB_DIR", "BUREAU_LOCAL", "LOCAL_TOKEN"].includes(m[1])) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
    }
  }
  await import(pathToFileURL(path.join(appRoot, "dist", "server.js")).href);
  await waitForHealth(url);
  return { url, port, workDir: work };
}
