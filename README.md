# Bureau

A local AI agent for running a small business.

[▶ Watch the launch film with sound (0:34)](https://cdn.jsdelivr.net/gh/ayushsatti/bureau-os@914aabddffed4d861cfe36b8f25d6e0dbccab8c7/docs/media/bureau-launch.mp4)

[![Bureau launch film showing how agents follow up on unpaid deposits](docs/media/bureau-launch.webp)](https://cdn.jsdelivr.net/gh/ayushsatti/bureau-os@914aabddffed4d861cfe36b8f25d6e0dbccab8c7/docs/media/bureau-launch.mp4)

[Download for Windows x64](https://github.com/ayushsatti/bureau-os/releases/download/v1.1.0/Bureau-Portable-1.1.0-win-x64.zip) · [Release notes](https://github.com/ayushsatti/bureau-os/releases/tag/v1.1.0) · [Build from source](#build-from-source) · [Contribute](CONTRIBUTING.md)

Tell Bureau what you sell, who buys it and how you work. It turns that information into a company brief and sets up a team of agents. You can edit the brief, give each agent a role and decide which actions need your approval.

You can ask for a specific piece of work right in the chat.

> Check which deposits are overdue. Draft a reminder for each client, skip anyone who replied this week, and show me the total before sending anything.

Bureau can use the invoices and messages in your workspace to do that work. Open **Queue & work** to follow each step and **Decisions** to review requests for approval.

![Bureau's team map for the fictional Northlight Studio, with agents for sales, marketing, finance and customer care](docs/images/team.png)

## Get started on Windows

1. Extract the [portable ZIP](https://github.com/ayushsatti/bureau-os/releases/download/v1.1.0/Bureau-Portable-1.1.0-win-x64.zip) and open **Bureau.exe** inside the folder. Keep the other files beside it. This build is unsigned. See the [Windows guide](docs/DESKTOP-WINDOWS.md) for checksum verification.
2. Under **Connect your AI**, choose Claude Code or Codex. If the CLI is already signed in, Bureau can use that session. Otherwise use **Sign in** to complete the provider's login. The built-in **Install** option needs Node.js and npm.
3. Enter your company name and what you sell. Add customers, prices, goals and any rules the team should follow. Choose **Write my brief and build the team**.
4. Review the generated brief and rules. Add a client or invoice before asking about your records. For a first task with just the brief, try `/skill weekly-plan Plan my next five working days`.

**No separate Bureau account or API key is required for desktop use with a supported CLI login.** Access and limits depend on your provider account. You can also choose **Use an API key instead** and enter an Anthropic or OpenAI key. API usage is billed by the provider.

## What you can delegate

| Area | A task to try |
| --- | --- |
| Sales | Find quotes that have gone unanswered for a week and draft follow-ups. |
| Customer care | Check the refund policy in Knowledge and draft a reply to the latest enquiry. |
| Finance | Summarize outstanding invoices by client and flag overdue deposits. |
| Marketing | Turn a service description into a carousel and a follow-up email. |
| Operations | Write an onboarding checklist and assign the first week's tasks. |

The CEO agent coordinates work across managers. Managers can split a job between workers and send a draft back for revision. You can also use `/agent` to ask a specific agent directly. [How delegation works](docs/AGENTS-AND-MCP.md)

<details>
<summary>See a sample report with fictional invoice data</summary>

![A report showing outstanding deposits, weekly payments and a follow-up checklist](docs/images/report.png)

</details>

## Customize the team

Bureau ships with **41 skills**. The [16 business workflows](server/agents/templates.ts) cover recurring jobs such as reviewing a pipeline and chasing deposits. The other [25 marketing skills](vendor/skills/marketingskills) come from [Corey Haines](CREDITS.md). Edit skills in **Skills & routines** or write your own. Scheduled routines need Bureau running.

The [content creation skill](vendor/content-creation/SKILL.md) includes guides for 11 formats, from short videos to case studies. It draws on aggregate patterns from 15,638 records. The public edition includes 22 original examples. It can write from your brief even when no example matches. [Read the format guides](vendor/content-creation/references/INDEX.md)

```text
/rule Ask me before offering a discount.
/skill cold-email Draft an introduction for a dental practice owner.
/tasks
Review this week's open quotes
Draft a Friday update for the team
```

Use `/help` for the [command guide](docs/LOCAL-AGENT.md).

## What stays local

The desktop app runs its server on your PC and stores business records in SQLite. **Server → Open data folder** opens the profile folder. The default work folder is `%USERPROFILE%\Bureau`. Back up the data folder separately from the app.

When an agent runs, relevant prompts and business records can go to the AI provider you chose. Connected services such as email also communicate externally. Review **Settings → Approvals** before using real customer data. A command you type with `/run` executes immediately with your user permissions. Commands can access files outside the work folder.

## Build from source

Use Node.js 22.13 or later. The release was tested with Node.js 26 on Windows.

```sh
git clone https://github.com/ayushsatti/bureau-os.git
cd bureau-os
npm ci
npm run desktop
```

For the hosted web version, run `npm run build` followed by `npm start` and open [localhost:8080](http://localhost:8080). Set `HOST=127.0.0.1` for a loopback-only server. Hosted mode uses accounts and provider API keys. [Hosted sign-in](docs/SIGN-IN.md) · [Configuration](.env.example) · [Deployment](docs/DEPLOY-HOSTINGER.md)

| Directory | What's there |
| --- | --- |
| [desktop](desktop) | Electron window, local server startup and Windows packaging |
| [server/agents](server/agents) | Agent roles, model adapters, task runner and scheduler |
| [server/ops](server/ops) | Operations shared by the agents, REST API and MCP server |
| [web](web) | React interface built with Vite |
| [vendor](vendor) | Content guides and bundled skills |

## Contributing and license

Fork the project, change the workflows, or send a pull request. The [contribution guide](CONTRIBUTING.md) explains how to run the tests and add a skill. See the [test report](docs/TEST-REPORT.md) for the checks behind this release.

Bureau is open source under the [ISC license](LICENSE). Keep the copyright and permission notice in redistributed copies. Third-party components retain their own [licenses and credits](CREDITS.md).
