export function money(n: number | null | undefined, currency = "USD", compact = false) {
  const v = Number(n ?? 0);
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: compact || Number.isInteger(v) ? 0 : 2, notation: compact && Math.abs(v) >= 10000 ? "compact" : "standard" }).format(v);
  } catch {
    return `${currency} ${v.toFixed(0)}`;
  }
}
export function usd(n: number) {
  if (n > 0 && n < 0.01) return "<$0.01";
  return `$${n.toFixed(n >= 100 ? 0 : 2)}`;
}
export function num(n: number) {
  return new Intl.NumberFormat(undefined, { notation: n >= 100000 ? "compact" : "standard" }).format(n);
}
export function ago(iso: string | null | undefined) {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 0) return inFuture(-s);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
function inFuture(s: number) {
  if (s < 3600) return `in ${Math.round(s / 60)}m`;
  if (s < 86400) return `in ${Math.round(s / 3600)}h`;
  return `in ${Math.round(s / 86400)}d`;
}
export function date(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  if (!iso) return "";
  return new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString(undefined, opts);
}
export function dateTime(iso: string | null | undefined) {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
export function initials(name: string) {
  const w = (name || "?").replace(/['’]s workers$/, "").split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] ?? "?").slice(0, 2)).toUpperCase();
}
export function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
export const STATUS_TONE: Record<string, string> = {
  queued: "", running: "info", waiting: "warn", blocked: "bad", done: "good", failed: "bad", cancelled: "",
  draft: "", sent: "info", partial: "warn", paid: "good", overdue: "bad", accepted: "good", declined: "bad", void: "",
  new: "warn", drafted: "info", replied: "good", idea: "", review: "warn", scheduled: "info", published: "good",
  open: "warn", answered: "good", expired: "",
  lead: "warn", customer: "good", partner: "info",
};
export const STATUS_LABEL: Record<string, string> = { queued: "Queued", running: "Working", waiting: "Waiting", blocked: "Stopped", done: "Done", failed: "Failed", cancelled: "Stopped by you" };
