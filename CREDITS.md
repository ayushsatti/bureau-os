# Credits

Bureau was created by [Ayush Satti](https://github.com/ayushsatti). The original code is available under the [ISC license](LICENSE).

## Skills bundled with Bureau

### Marketing Skills for AI Agents
- **Author:** Corey Haines
- **Source:** https://github.com/coreyhaines31/marketingskills
- **Licence:** MIT (full text in `vendor/skills/marketingskills/LICENSE`)
- **Fetched:** 2026-12-23. Each `SKILL.md` is copied unchanged. Bureau adds a short note at the top when it loads a skill, pointing agents to the company brief instead of the reference files the original links to.

| Skill | Original |
|---|---|
| ad-creative | [skills/ad-creative](https://github.com/coreyhaines31/marketingskills/tree/main/skills/ad-creative) |
| ads | [skills/ads](https://github.com/coreyhaines31/marketingskills/tree/main/skills/ads) |
| ai-seo | [skills/ai-seo](https://github.com/coreyhaines31/marketingskills/tree/main/skills/ai-seo) |
| cold-email | [skills/cold-email](https://github.com/coreyhaines31/marketingskills/tree/main/skills/cold-email) |
| competitor-profiling | [skills/competitor-profiling](https://github.com/coreyhaines31/marketingskills/tree/main/skills/competitor-profiling) |
| content-strategy | [skills/content-strategy](https://github.com/coreyhaines31/marketingskills/tree/main/skills/content-strategy) |
| copy-editing | [skills/copy-editing](https://github.com/coreyhaines31/marketingskills/tree/main/skills/copy-editing) |
| copywriting | [skills/copywriting](https://github.com/coreyhaines31/marketingskills/tree/main/skills/copywriting) |
| cro | [skills/cro](https://github.com/coreyhaines31/marketingskills/tree/main/skills/cro) |
| customer-research | [skills/customer-research](https://github.com/coreyhaines31/marketingskills/tree/main/skills/customer-research) |
| emails | [skills/emails](https://github.com/coreyhaines31/marketingskills/tree/main/skills/emails) |
| launch | [skills/launch](https://github.com/coreyhaines31/marketingskills/tree/main/skills/launch) |
| lead-magnets | [skills/lead-magnets](https://github.com/coreyhaines31/marketingskills/tree/main/skills/lead-magnets) |
| marketing-plan | [skills/marketing-plan](https://github.com/coreyhaines31/marketingskills/tree/main/skills/marketing-plan) |
| marketing-psychology | [skills/marketing-psychology](https://github.com/coreyhaines31/marketingskills/tree/main/skills/marketing-psychology) |
| offers | [skills/offers](https://github.com/coreyhaines31/marketingskills/tree/main/skills/offers) |
| onboarding | [skills/onboarding](https://github.com/coreyhaines31/marketingskills/tree/main/skills/onboarding) |
| pricing | [skills/pricing](https://github.com/coreyhaines31/marketingskills/tree/main/skills/pricing) |
| product-marketing | [skills/product-marketing](https://github.com/coreyhaines31/marketingskills/tree/main/skills/product-marketing) |
| prospecting | [skills/prospecting](https://github.com/coreyhaines31/marketingskills/tree/main/skills/prospecting) |
| public-relations | [skills/public-relations](https://github.com/coreyhaines31/marketingskills/tree/main/skills/public-relations) |
| referrals | [skills/referrals](https://github.com/coreyhaines31/marketingskills/tree/main/skills/referrals) |
| sales-enablement | [skills/sales-enablement](https://github.com/coreyhaines31/marketingskills/tree/main/skills/sales-enablement) |
| seo-audit | [skills/seo-audit](https://github.com/coreyhaines31/marketingskills/tree/main/skills/seo-audit) |
| social | [skills/social](https://github.com/coreyhaines31/marketingskills/tree/main/skills/social) |

### Content creation skill
The content workflow grew out of Uniqindo’s in-house skill. This edition includes original sample copy, format guides and aggregate observations from 15,638 records. The original collection is excluded.

## Inspiration
- **Hermes Agent** by Nous Research (MIT), https://github.com/NousResearch/hermes-agent. Bureau's chat-first layout, slash commands and skills idea follow the same spirit. No code, artwork, logos or branding were copied.

## Engines
Bureau talks to **Claude Code** (Anthropic) and **Codex** (OpenAI) through the official command-line tools the user installs and signs in to on their own computer. The CLIs manage their own sign-in. Bureau also supports optional API keys. Claude, Claude Code, Codex, ChatGPT and OpenAI are trademarks of their owners; Bureau isn't affiliated with or endorsed by them.

## Software
Bureau uses open-source packages including Fastify, React, React Router, Vite, Zod, Electron and electron-builder (all MIT), DM Sans and IBM Plex Mono fonts (SIL Open Font License), and Node.js's built-in SQLite. See `package.json` for the full list; individual packages retain their own licenses.
