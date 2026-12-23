import { config } from "./config.js";
import { db } from "./db.js";
import { buildApp } from "./app.js";
import { startRunner } from "./agents/runtime.js";
import { startScheduler } from "./agents/scheduler.js";
import { seedBuiltinSkills } from "./agents/builder.js";
import { importLibrary } from "./content/library.js";
import { ensureLocalOwner } from "./auth/session.js";

async function main() {
  db();
  seedBuiltinSkills();
  if (config.local.enabled) ensureLocalOwner();
  const lib = importLibrary();
  console.log(lib.skipped ? `Content library ready (${lib.imported} examples).` : `Content library imported: ${lib.imported} examples.`);
  const app = await buildApp({ logger: config.isProd });
  if (config.runWorkers) {
    startRunner();
    startScheduler();
  }
  await app.listen({ port: config.port, host: config.host });
  console.log(`${config.brand.name} is running at ${config.baseUrl} (listening on ${config.host}:${config.port})`);
  const stop = async () => {
    await app.close();
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
