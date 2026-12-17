# Security policy

## Reporting a vulnerability

**Please don't open a public issue for a vulnerability.** Report it privately, through GitHub:

1. Go to the repository's [Security tab](https://github.com/shubranshugupta/authentication/security).
2. Click **Report a vulnerability**, and describe it: what's affected, how to reproduce it, and what someone could do with it.

Only the maintainers see the report. You'll get an answer within 7 days. We'll keep you told while it's fixed, and credit you in the release notes if you'd like.

Please give us the time to fix it and release the fix before you publish anything about it.

## Supported versions

Fixes go into the newest minor version.

| Version | Supported |
|---|---|
| 2.0.x | Yes |
| 1.0.x | No: upgrade to 2.0 ([how](docs/upgrading.md#from-100-to-200)) |

A release that fixes a vulnerability says so in the [changelog](CHANGELOG.md).

## How AuthCore is built to be safe

[docs/security.md](docs/security.md) describes what AuthCore protects and how, the secrets you keep for it, and what you're responsible for when you run it.
