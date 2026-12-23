/** Built-in skills and team building blocks. Skill text is plain words so owners can read and edit it. */

export interface SkillTemplate {
  slug: string;
  name: string;
  area: string;
  summary: string;
  instructions: string;
  schedule?: { cadence: "daily" | "weekly"; hour: number; weekday?: number; brief: string };
}

export const AREAS: Record<string, { label: string; color: string; defaultName: string; title: string; mission: string }> = {
  support: { label: "Clients", color: "#1F6E80", defaultName: "Juno", title: "Head of Client Care", mission: "Every customer message gets a fast, warm, correct reply. Reviews get answered. Nobody waits." },
  sales: { label: "Sales", color: "#C93434", defaultName: "Rhea", title: "Head of Sales", mission: "Turn leads into paying clients: qualify, follow up on every quote, keep the pipeline moving." },
  money: { label: "Money", color: "#0A0A0A", defaultName: "Otto", title: "Head of Finance", mission: "Get paid on time: invoices out, deposits chased, overdue balances followed up, and a clear weekly money picture." },
  marketing: { label: "Marketing", color: "#6B6B12", defaultName: "Iris", title: "Head of Marketing", mission: "Keep the brand visible with content that sounds human and brings in enquiries." },
  operations: { label: "Operations", color: "#3D3D3A", defaultName: "Felix", title: "Head of Operations", mission: "Keep the business running smoothly: processes written down, tasks tracked, nothing dropped." },
};

export const SKILLS: SkillTemplate[] = [
  {
    slug: "client-replies",
    name: "Client replies",
    area: "support",
    summary: "Drafts a reply to every new customer message, in your voice, using your prices and policies.",
    instructions: `Goal: every new message gets a correct, warm reply quickly.
1. inbox_list with status "new". For each message, inbox_get it and read the sender's history (contacts_get when there is a contact).
2. knowledge_search for anything the message asks about (prices, availability, policies, turnaround). Never invent prices, dates or promises. If the knowledge base doesn't have the answer, say what you'd need and use a placeholder like [confirm price].
3. Write the reply: answer the question in the first line, keep it short, sound like a real person from this business, end with one clear next step.
4. Save it with inbox_save_draft. Then send it with inbox_reply (the owner's approval settings decide whether it goes straight away).
5. Record a metric replies_drafted with the count.`,
    schedule: { cadence: "daily", hour: 9, brief: "Reply to every new customer message in the inbox." },
  },
  {
    slug: "review-replies",
    name: "Review replies",
    area: "support",
    summary: "Answers reviews: thanks the happy ones by name, calms the unhappy ones and takes it offline.",
    instructions: `Reviews arrive in the inbox with channel "review".
- Positive: thank them by name, mention one specific thing they said, invite them back. Two or three sentences.
- Mixed or negative: thank them, own the problem without excuses, say what you'll do, offer a direct line to fix it. Never argue, never blame the customer, never mention discounts unless the knowledge base says to.
Save each reply with inbox_save_draft, then inbox_reply if the review came by email. Mark review messages done when the reply is ready.`,
  },
  {
    slug: "chase-deposits",
    name: "Chase deposits",
    area: "money",
    summary: "Finds bookings whose deposit isn't paid and sends a friendly reminder.",
    instructions: `1. invoices_list with unpaid_deposit true.
2. Skip any reminded in the last 3 days (last_reminder_at).
3. For each, write a short, friendly reminder: what the deposit is for, the amount, why it matters (it holds their date/slot), and the link. No guilt, no threats.
4. Send with invoices_remind.
5. Finish with a one-paragraph summary: how many chased, total deposits outstanding. Record metric deposits_chased.`,
    schedule: { cadence: "daily", hour: 10, brief: "Chase any unpaid deposits." },
  },
  {
    slug: "quote-follow-ups",
    name: "Quote follow-ups",
    area: "sales",
    summary: "Follows up on quotes that went quiet, and moves the deal along.",
    instructions: `1. invoices_list kind "quote" status "sent". Follow up when sent_at is 3+ days ago and there was no reminder in the last 4 days.
2. Write a short follow-up that adds something useful (an answer to a likely question, a timing note, a small idea) instead of "just checking in". One question at the end that is easy to answer.
3. Send with invoices_remind. Update the linked deal (deals_list, deals_update) to "proposal" or "negotiation" if needed.
4. Record metric quotes_followed_up.`,
    schedule: { cadence: "daily", hour: 11, brief: "Follow up on quotes that have gone quiet." },
  },
  {
    slug: "overdue-invoices",
    name: "Overdue invoices",
    area: "money",
    summary: "Politely follows up on overdue invoices, firmer the later they get.",
    instructions: `1. invoices_list status "overdue".
2. Tone by days overdue: 1-7 friendly nudge; 8-30 clear reminder with the amount and due date; 30+ firm, ask for a date they will pay, offer a call. Always polite.
3. Skip anything reminded in the last 5 days. Send with invoices_remind.
4. If something is over 45 days overdue, ask the owner (ask_owner) whether to pause work for that client.`,
    schedule: { cadence: "weekly", hour: 10, weekday: 2, brief: "Follow up on overdue invoices." },
  },
  {
    slug: "weekly-money-summary",
    name: "Weekly money summary",
    area: "money",
    summary: "A one-page picture of money in, money owed and what to do about it.",
    instructions: `1. workspace_overview, then invoices_list (all) and deals_list.
2. Work out: paid this week and this month, outstanding, overdue (and who), unpaid deposits, pipeline value, deals won.
3. Publish documents_create kind "report" titled "Money this week" with:
   - stats: 4 to 6 big numbers (paid this month, outstanding, overdue, pipeline), with a delta where you can.
   - a bar chart of money paid per week for the last 6 weeks (or by client if that's more useful).
   - a checklist of the 3 to 5 actions that would bring in the most money soonest.
   Body: short, plain words, no jargon.`,
    schedule: { cadence: "weekly", hour: 8, weekday: 1, brief: "Write this week's money summary." },
  },
  {
    slug: "lead-qualification",
    name: "Lead qualification",
    area: "sales",
    summary: "Scores new leads, tags them and opens deals for the promising ones.",
    instructions: `1. contacts_list kind "lead". Look at leads without a score.
2. Score 0-100 from what you know: fit with what the business sells, budget signals, urgency, how they found us. Write one line of reasoning in the contact's notes.
3. contacts_update with score and tags (hot, warm, cold).
4. For hot leads (70+), create a deal (deals_create) if none exists, and save a suggested first message with inbox_save_draft if they wrote in.`,
  },
  {
    slug: "pipeline-review",
    name: "Pipeline review",
    area: "sales",
    summary: "Looks at every open deal, flags the stuck ones and says what to do next.",
    instructions: `deals_list, then for each open deal decide: on track, stuck (no change in 10+ days), or at risk. Publish a report with stats (open value, deals by stage), a bar chart of value by stage, and a checklist of next actions, one per stuck deal.`,
    schedule: { cadence: "weekly", hour: 9, weekday: 1, brief: "Review the sales pipeline." },
  },
  {
    slug: "content-creation",
    name: "Content creation",
    area: "marketing",
    summary: "Writes posts, scripts, emails and ads from your company brief and format guides.",
    instructions: "(Loaded from the built-in content library.)",
  },
  {
    slug: "content-calendar",
    name: "Content calendar",
    area: "marketing",
    summary: "Plans and drafts the next two weeks of posts into the calendar.",
    instructions: `1. Read the business profile and knowledge base (brand voice, offers, recent wins). content_list to avoid repeats.
2. Plan 6 to 10 posts across the platforms the business uses, mixing: proof (a result or story), teaching (a tip customers value), behind the scenes, offer.
3. For each, use the content creation skill: read the platform playbook (content_read_playbook), use content_search_examples if helpful, and continue from the brief if there are no matches.
4. Save each with content_create (status "review", scheduled_for a sensible date and time).
5. Publish a short plan document listing what's planned and why.`,
    schedule: { cadence: "weekly", hour: 9, weekday: 4, brief: "Plan and draft the next two weeks of content." },
  },
  {
    slug: "instagram-carousel",
    name: "Instagram carousel",
    area: "marketing",
    summary: "A ready-to-design carousel: cover, slides and caption.",
    instructions: `Read content_read_playbook "patterns/instagram-threads-captions" and search examples (library instagram-threads-captions, format carousel).
Write: cover slide (one promise, under 8 words), 5 to 8 slides (one idea each, 15 to 30 words), last slide with a save/share prompt, and a caption under 125 characters before the fold. Add a short design note per slide (what's on screen). Save with content_create platform instagram format carousel status review.`,
  },
  {
    slug: "website-review",
    name: "Website review",
    area: "marketing",
    summary: "Reads the website and says what to fix first to get more enquiries.",
    instructions: `web_read_page the homepage (from the business profile) and up to 3 key pages. Judge: does the first screen say what you do, for whom, and what to do next? Is there proof? Is the call to action clear? Is the copy specific? Basic SEO (title, headings). Publish a report with a checklist of fixes in order of impact and rewritten hero copy (2 options).`,
  },
  {
    slug: "competitor-scan",
    name: "Competitor scan",
    area: "marketing",
    summary: "Looks at competitors' sites and offers and finds gaps you can use.",
    instructions: `Use web search if available, otherwise web_read_page on competitor sites the owner named or the knowledge base lists. For each: offer, price signals, positioning, proof. Publish a report: a table in markdown, 3 opportunities, 3 risks. Mark anything you couldn't confirm.`,
  },
  {
    slug: "sop-writer",
    name: "Process writer",
    area: "operations",
    summary: "Turns how you do something into a clear step-by-step process the team can follow.",
    instructions: `Write a standard operating procedure: purpose, when it applies, who does it, numbered steps, checks, common mistakes. Save it to the knowledge base with knowledge_create (tag "process") so every agent follows it.`,
  },
  {
    slug: "customer-onboarding",
    name: "Client onboarding",
    area: "operations",
    summary: "Welcome email, kick-off checklist and tasks for a new client.",
    instructions: `For the new client: draft a welcome email (what happens next, what you need from them, when), create tasks for the people involved (tasks_create), and save a checklist report. Send the welcome email with email_send.`,
  },
  {
    slug: "weekly-plan",
    name: "Weekly plan",
    area: "general",
    summary: "Monday plan: what matters most this week, and who on the team is doing what.",
    instructions: `workspace_overview, open tasks, open questions, recent reports. Publish a plan document: top 3 priorities with the reason, what each manager will do this week, and what needs the owner. Then delegate the work to the managers.`,
    schedule: { cadence: "weekly", hour: 8, weekday: 1, brief: "Make this week's plan and get the team started." },
  },
];

export const SKILL_AREAS_DEFAULT: Record<string, string[]> = {
  support: ["client-replies", "review-replies"],
  sales: ["lead-qualification", "quote-follow-ups", "pipeline-review"],
  money: ["chase-deposits", "overdue-invoices", "weekly-money-summary"],
  marketing: ["content-creation", "content-calendar", "instagram-carousel", "website-review", "competitor-scan"],
  operations: ["sop-writer", "customer-onboarding"],
};

/** Which managers a business gets when no model is connected to design the team. */
export function presetAreas(description: string): string[] {
  const d = description.toLowerCase();
  const has = (...w: string[]) => w.some((x) => d.includes(x));
  if (has("agency", "studio", "consult", "freelanc", "design", "marketing")) return ["sales", "marketing", "money", "support"];
  if (has("shop", "store", "ecommerce", "e-commerce", "boutique", "retail", "brand", "product")) return ["support", "marketing", "money", "operations"];
  if (has("salon", "clinic", "spa", "gym", "studio", "photograph", "wedding", "event", "plumb", "contractor", "repair", "cleaning", "tutor", "coach"))
    return ["support", "sales", "money", "marketing"];
  if (has("restaurant", "cafe", "bakery", "food", "catering")) return ["support", "marketing", "operations", "money"];
  if (has("saas", "software", "app", "startup")) return ["support", "marketing", "sales", "operations"];
  return ["support", "sales", "money", "marketing"];
}
