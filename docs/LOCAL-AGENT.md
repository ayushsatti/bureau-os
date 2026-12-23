# Running Bureau on your computer

Open Bureau and choose **Connect your AI**. The desktop app has one local owner. Claude Code and Codex manage their own logins. Bureau checks the installed command-line tools and asks each for its sign-in status.

| Engine | Install through npm | Sign in | Check |
| --- | --- | --- | --- |
| Claude Code | `npm install -g @anthropic-ai/claude-code` | `claude auth login` | `claude auth status` |
| Codex | `npm install -g @openai/codex` | `codex login` | `codex login status` |

The app's **Install** and **Sign in** controls open a terminal. Complete the provider's instructions and return to Bureau. Use a login that permits the selected CLI. Provider limits still apply. For direct API access choose **Use an API key instead**.

## Company setup

Start with a name and a description of what you sell. Add details that affect decisions, such as the deposit required to book a job, how soon you reply and which promises need your approval. The connected model drafts a brief, ideal customer profiles and house rules. Review them under **Company, ICPs & rules** before assigning work.

## Chat commands

| Command | Effect |
| --- | --- |
| `/tasks` followed by one task per line | Queue several jobs |
| `/agent Iris Plan a product launch` | Give a task to a named agent |
| `/skill quote-follow-ups Review open quotes` | Run a skill by slug |
| `/rule Ask before changing a price` | Add a standing instruction |
| `/rules`, `/skills` | List current rules or skills |
| `/engine claude-code`, `/engine codex`, `/engine auto` | Choose the preferred engine |
| `/run node --version` | Run a local command immediately |
| `/help` | See the command list |

Bureau asks the CLI for a structured reply or a request to use a Bureau tool. It invokes Claude Code with its built-in tools disabled and requests a read-only sandbox from Codex. Bureau applies the workspace approval policy to its own actions. An agent's request to run a shell command needs approval by default. Commands you type yourself run as your current user.

## Extending Bureau

Use [the contribution guide](../CONTRIBUTING.md) to add skills. For the local server, the desktop shell sets a random token on each launch and binds to 127.0.0.1. Use `npm run desktop` for this mode. See the [hosted sign-in guide](SIGN-IN.md) if you need multiple user accounts.
