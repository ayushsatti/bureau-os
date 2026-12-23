# Reporting security issues

Use [GitHub private vulnerability reporting](https://github.com/ayushsatti/bureau-os/security/advisories/new) for security reports. Include the version, operating system, desktop or hosted mode and a minimal example with fictional data. Keep credentials, company records and exploitable details out of public issues.

## Running Bureau

The desktop app listens on the loopback interface and sets a fresh local session cookie at launch. Protect your Windows account and your data folder. Backups can contain private messages, business records and the secret used to protect stored provider keys.

Review approval settings before connecting services. Commands you enter with `/run` execute immediately. Keep agent command approval enabled and check the exact command and directory before accepting.

For a hosted installation, keep local mode and `ALLOW_COMMANDS` disabled. Configure HTTPS, a private data directory and a persistent `APP_SECRET`. Check who can register and who has administrative access before exposing a server to the internet.
