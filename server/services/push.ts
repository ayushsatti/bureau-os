import * as webpush from "web-push";
import { config } from "../config.js";
import { all, run } from "../db.js";

let configured = false;
function setup() {
  if (configured) return true;
  if (!config.push.publicKey || !config.push.privateKey) return false;
  webpush.setVapidDetails(config.push.subject, config.push.publicKey, config.push.privateKey);
  configured = true;
  return true;
}

export const pushEnabled = () => !!(config.push.publicKey && config.push.privateKey);

/** Phone/desktop notifications (Web Push) for everyone in a workspace who turned them on. */
export async function notifyUsers(workspaceId: string, payload: { title: string; body: string; url?: string }) {
  if (config.isTest || !setup()) return;
  const subs = all<{ id: string; endpoint: string; keys: string }>("SELECT id, endpoint, keys FROM push_subscriptions WHERE workspace_id = ?", workspaceId);
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: JSON.parse(s.keys) }, JSON.stringify(payload), { TTL: 3600 });
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) run("DELETE FROM push_subscriptions WHERE id = ?", s.id);
      }
    }),
  );
}
