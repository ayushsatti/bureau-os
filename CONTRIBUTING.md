# Contributing to Bureau

For a bug, [open an issue](https://github.com/ayushsatti/bureau-os/issues) with your operating system, Bureau version, steps to reproduce and what you expected. Say whether you used desktop or hosted mode. Replace real company records with fictional data. For security issues, see [SECURITY.md](SECURITY.md).

## Local development

Fork the repository and create a branch from `main`. Use Node.js 22.13 or newer.

```sh
npm ci
npm run typecheck
npm test
npm run build
```

Use `npm run desktop` to open the Electron app. For the web interface, `npm run dev` starts the API on port 8080 and Vite on 5173. Use a disposable workspace for development. The server tests create temporary databases and simulate model providers.

## Adding a skill

Start with a task that has a clear input and a result someone can check. Define the records the agent should read, the missing information it must ask for and the point where it should stop for approval.

- For a personal workflow, edit **Skills & routines** in the app.
- For a new built-in workflow, add a unique slug in [templates.ts](server/agents/templates.ts) and assign it to the relevant team in `SKILL_AREAS_DEFAULT`.
- For an external collection, include a license and source information. See the [existing collection](vendor/skills/marketingskills/SOURCE.json).
- For a writing guide, update the [format index](vendor/content-creation/references/INDEX.md), add original samples and extend the library checks in [server.test.ts](tests/server.test.ts).

In your pull request, explain the problem, describe the change and list the checks you ran. Include a screenshot for interface changes. Leave generated builds, credentials and local databases out of the commit.
