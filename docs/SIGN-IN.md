# Hosted accounts and AI access

For desktop Claude Code and Codex login, use the [local guide](LOCAL-AGENT.md).

The hosted server supports email and password accounts. It also contains OpenID Connect adapters for Claude, ChatGPT and Google. Those buttons identify the person logging into Bureau. Hosted AI work uses an Anthropic or OpenAI API key, configured for the workspace or the server.

## Configure a hosted provider

1. Set `BASE_URL` to the HTTPS origin of your deployment.
2. Obtain a web client ID and secret from a provider that supports your application. Access can depend on provider approval.
3. Register the corresponding callback URL and set the variables below on the server. Keep client secrets out of the browser and Git.
4. Restart Bureau and test sign-in with a separate user before inviting your team.

| Provider | Variables | Path after your origin |
| --- | --- | --- |
| Claude | `CLAUDE_CLIENT_ID`, `CLAUDE_CLIENT_SECRET` | `/auth/oidc/claude/callback` |
| ChatGPT | `CHATGPT_CLIENT_ID`, `CHATGPT_CLIENT_SECRET` | `/auth/oidc/chatgpt/callback` |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `/auth/oidc/google/callback` |

See [the adapter code](../server/auth/oidc.ts) and [server configuration](../server/config.ts) for the expected endpoints. The test suite uses a simulated identity provider. Live provider registration and acceptance were outside the release tests.
