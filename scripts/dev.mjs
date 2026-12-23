// Runs the API server (with reload) and the Vite dev server together.
import { spawn } from "node:child_process";
const run = (cmd, args) => spawn(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
const a = run("npx", ["tsx", "watch", "server/index.ts"]);
const b = run("npx", ["vite", "--config", "web/vite.config.ts"]);
const stop = () => { a.kill(); b.kill(); process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
