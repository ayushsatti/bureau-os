import { insert, one, run } from "../db.js";
import { id, now, token, addDays } from "../util.js";
import { emit } from "./events.js";

/**
 * Sample records so a new owner (or a sales demo) can see the OS working before importing real data.
 * Every sample row is flagged sample=1 and can be removed in one click. Nothing is sent anywhere.
 */
export function loadSampleData(ws: string) {
  if (one("SELECT 1 FROM contacts WHERE workspace_id = ? AND sample = 1", ws)) return { loaded: false, message: "Sample data is already loaded." };
  const day = (n: number) => addDays(new Date(), n).slice(0, 10);
  const ts = (n: number) => addDays(new Date(), n);
  const contacts = [
    { name: "Priya Raman", email: "priya.raman@example.com", company: "Raman Interiors", kind: "customer", source: "referral" },
    { name: "Daniel Okafor", email: "daniel@example.com", company: "Okafor & Sons", kind: "customer", source: "website" },
    { name: "Mei Tanaka", email: "mei.tanaka@example.com", company: "Bloom Florals", kind: "lead", source: "instagram" },
    { name: "Lucas Ferreira", email: "lucas.f@example.com", company: "Ferreira Fitness", kind: "lead", source: "website" },
    { name: "Hannah Weiss", email: "hannah@example.com", company: "Weiss Dental", kind: "customer", source: "google" },
    { name: "Arjun Mehta", email: "arjun.mehta@example.com", company: "Mehta Realty", kind: "lead", source: "referral" },
  ];
  const cid: string[] = [];
  for (const [i, c] of contacts.entries()) {
    const x = id("con");
    cid.push(x);
    insert("contacts", { id: x, workspace_id: ws, ...c, tags: c.kind === "lead" ? ["new"] : ["repeat"], notes: "", sample: 1, created_at: ts(-30 + i * 4), updated_at: ts(-10 + i) });
  }
  const deals: [string, number, string, number][] = [
    ["Showroom refresh", 4200, "proposal", 2],
    ["Spring campaign", 2800, "negotiation", 3],
    ["Monthly retainer", 1500, "qualified", 5],
    ["Brand photoshoot", 950, "new", 2],
    ["Website rebuild", 6400, "won", 1],
  ];
  for (const [title, value, stage, c] of deals) insert("deals", { id: id("deal"), workspace_id: ws, contact_id: cid[c], title, value, stage, notes: "", sample: 1, created_at: ts(-20), updated_at: ts(stage === "won" ? -2 : -8) });

  const inv = (kind: string, number: string, c: number, items: { description: string; quantity: number; unit_price: number }[], status: string, opts: Record<string, unknown> = {}) => {
    const subtotal = items.reduce((s, i) => s + i.quantity * i.unit_price, 0);
    insert("invoices", { id: id("inv"), workspace_id: ws, contact_id: cid[c], kind, number, status, currency: "USD", items, tax_rate: 0, subtotal, tax: 0, total: subtotal, public_token: token(18), notes: "", sample: 1, created_at: ts(-25), updated_at: ts(-3), issue_date: day(-25), ...opts });
  };
  inv("invoice", "INV-S001", 4, [{ description: "Website rebuild, final payment", quantity: 1, unit_price: 3200 }], "paid", { amount_paid: 3200, paid_at: ts(-4), sent_at: ts(-18), due_date: day(-4) });
  inv("invoice", "INV-S002", 1, [{ description: "Product photography (half day)", quantity: 1, unit_price: 850 }], "sent", { sent_at: ts(-30), due_date: day(-9) });
  inv("invoice", "INV-S003", 0, [{ description: "Showroom design, deposit invoice", quantity: 1, unit_price: 4200 }], "sent", { sent_at: ts(-5), due_date: day(10), deposit_amount: 1260, deposit_paid: 0 });
  inv("invoice", "INV-S004", 4, [{ description: "Monthly social content", quantity: 1, unit_price: 1500 }], "paid", { amount_paid: 1500, paid_at: ts(-11), sent_at: ts(-20), due_date: day(-11) });
  inv("quote", "Q-S001", 2, [{ description: "Spring campaign: 12 posts + 4 reels", quantity: 1, unit_price: 2800 }], "sent", { sent_at: ts(-6) });
  inv("quote", "Q-S002", 3, [{ description: "Brand photoshoot", quantity: 1, unit_price: 950 }], "sent", { sent_at: ts(-2) });

  const msgs = [
    { channel: "form", from_name: "Mei Tanaka", from_email: "mei.tanaka@example.com", subject: "Spring campaign question", body: "Hi! Loved the quote. Can the four reels be filmed at our shop on a Saturday? And is the deposit refundable if we move the date?", c: 2 },
    { channel: "email", from_name: "Daniel Okafor", from_email: "daniel@example.com", subject: "Invoice INV-S002", body: "Sorry, I lost track of this one. Can you resend the invoice? Also do you take bank transfer?", c: 1 },
    { channel: "review", from_name: "Hannah Weiss", from_email: "hannah@example.com", subject: "Google review: 5 stars", body: "Fast, thoughtful and they actually listened. Our new site brought in three new patients in the first week.", c: 4 },
  ];
  for (const [i, m] of msgs.entries()) insert("inbox", { id: id("msg"), workspace_id: ws, channel: m.channel, from_name: m.from_name, from_email: m.from_email, subject: m.subject, body: m.body, status: "new", contact_id: cid[m.c], sample: 1, created_at: ts(-1 + i * 0.2), updated_at: ts(-1) });

  const content = [
    ["instagram", "carousel", "5 things clients ask before a rebrand", "review", 2],
    ["linkedin", "post", "What a 3-week website rebuild taught us about saying no", "draft", 4],
    ["instagram", "reel", "Behind the scenes: shoot day", "scheduled", 1],
  ] as const;
  for (const [platform, format, title, status, d] of content)
    insert("content_items", { id: id("cnt"), workspace_id: ws, platform, format, title, body: `${title}\n\n(Sample draft.)`, status, scheduled_for: ts(d), sample: 1, created_at: ts(-2), updated_at: ts(-1) });

  insert("knowledge", { id: id("kb"), workspace_id: ws, title: "Price list (sample)", body: "Website rebuild from $3,200. Half-day photoshoot $850. Monthly social content $1,500/month. Deposits: 30% to book a date, refundable up to 14 days before.", tags: ["prices"], sample: 1, created_at: now(), updated_at: now() });
  insert("knowledge", { id: id("kb"), workspace_id: ws, title: "Payment methods (sample)", body: "We take card through the invoice link and bank transfer. Invoices are due in 14 days.", tags: ["policy"], sample: 1, created_at: now(), updated_at: now() });
  insert("tasks", { id: id("task"), workspace_id: ws, title: "Call Arjun about the realty listing photos", notes: "", status: "todo", due_date: day(1), sample: 1, created_at: now(), updated_at: now() });

  emit(ws, "record.changed", { sample: true });
  return { loaded: true };
}

export function removeSampleData(ws: string) {
  for (const t of ["contacts", "deals", "invoices", "inbox", "content_items", "knowledge", "tasks", "documents"]) run(`DELETE FROM ${t} WHERE workspace_id = ? AND sample = 1`, ws);
  emit(ws, "record.changed", { sample: false });
  return { removed: true };
}
