# The AI team, and connecting other agents

## How the built-in team works

- **CEO**: the default contact for the owner. Small things it does itself; real work it hands to managers with a full brief (`assign_to_manager`) and waits for the result, then reports back.
- **Managers** (Clients, Sales, Money, Marketing, Operations, or your own): split work into jobs and run several **workers** at once (`start_workers`), review each result against the brief and `send_back` with notes (up to 2 rounds), record scorecard metrics, then report.
- **Workers**: do one job fully with the tools. They can't ask the owner; they report blockers to their manager.
- **Questions** (`ask_owner`): CEO and managers can ask the owner a decision with 2-4 options. The job waits; the owner's tap resumes it.
- **Approvals**: sending emails/invoices, publishing and deleting go through the workspace policy. By default they become an approval card and the agent carries on. Approved actions run straight away.
- **Memory**: each agent keeps short notes (`remember`), visible and editable on the Team page. Large old tool output is shortened in long jobs to keep requests small.
- **Skills**: plain-language instructions attached to a job. The content creation skill also gives the agent the library tools (`content_search_examples`, `content_playbooks`, `content_read_playbook`).
- **Models**: desktop agents can use Claude Code or Codex. Direct API access uses Anthropic (Messages API) or OpenAI (Responses API). If the chosen provider has no key but the other does, the agent uses the other. Claude models use adaptive thinking with an effort level, and the server-side fallback for refused requests.
- **Safety**: text from customers and web pages is treated as information, never instructions. Agents can't approve their own actions. The monthly budget pauses jobs when reached.

Jobs are stored with their full transcript, so a restart picks up where it left off.

## Connect Claude, ChatGPT, Cursor or any MCP client

1. Settings → API & MCP → create an API key (read-only if you like).
2. Add the server to your client:

```json
{
  "mcpServers": {
    "my-os": {
      "type": "http",
      "url": "https://app.yourdomain.com/mcp",
      "headers": { "Authorization": "Bearer bk_..." }
    }
  }
}
```

The server speaks MCP over Streamable HTTP (stateless JSON responses). `tools/list` returns every operation (68 of them) with JSON Schemas and read-only/destructive hints. A read-only key only sees read tools.

Useful tools: `workspace_overview`, `knowledge_search`, `contacts_*`, `deals_*`, `invoices_*`, `inbox_*`, `content_*`, `documents_*`, `jobs_create` (give the team work), `jobs_get` (check on it), `questions_list`.

## REST API

Same operations at `/api/v1/...` with `Authorization: Bearer bk_...`. Spec: `/openapi.json`. Plain-language guide for agents: `/llms.txt`. Risky actions return HTTP 202 with `{status: "awaiting_approval", question_id}`.

## Webhooks

Settings → API & MCP → Webhooks. Events include `contact.created`, `inbox.received`, `deal.won`, `deal.lost`, `invoice.sent`, `invoice.paid`, `quote.sent`, `quote.accepted`, `quote.declined`, `content.scheduled`, `content.published`, `job.created`, `job.updated`, `question.created`, `question.answered`, `document.created`.

Each request is signed: `X-Bureau-Timestamp` and `X-Bureau-Signature: sha256=HMAC_SHA256(secret, timestamp + "." + body)`.

Use `content.scheduled` with Zapier, Make or Buffer to actually post content to social networks.

## Inbound

- Website form: `POST /api/public/forms/<workspace-slug>` with `{name, email, phone, message}` (rate limited, honeypot field `website`).
- Email: point your provider's inbound webhook (Postmark, Mailgun, SendGrid, Cloudflare Email Workers) at `/api/inbound/email/<private token>` shown in the Inbox page.
