# Bureau 1.1.0 release checks

Tested on Windows x64 with Node.js 26.13.1.

| Check | Result |
| --- | --- |
| TypeScript and production build | Passed |
| `npm test` | 19 passed, 0 skipped |
| Local desktop routes rendered against a temporary server | 24 passed |
| Hosted routes rendered against a temporary server | 29 passed |
| Static preview | 24 screens rendered |
| Portable Windows app | Launched with a fresh profile. Loaded 41 skills and 22 content examples. Completed the company setup flow with a simulated Claude Code executable. |

The tests exercise session checks, company setup, approval policies, delegation, invoices, API access, MCP and the content library. The CLI tests use stand-ins for Claude Code and Codex. The Codex test checks the read-only argument, request schema and structured response. The rendering tests use jsdom. The README screenshots come from the preview in Edge with fictional data.

Live provider sign-in, paid model calls, email delivery, Stripe checkout, push notifications, Docker deployment and other operating systems were not tested. The Windows ZIP is unsigned.
