# Installing AuthCore on a server

This folder runs all of AuthCore on one Linux server with Docker Compose. It's sized for a few hundred users, and you can have it running in about 20 minutes, half of it building the images.

**What runs:**

| Service | What it is |
|---|---|
| `caddy` | HTTPS for both domains, with certificates from Let's Encrypt that it renews itself. The only service reachable from outside (ports 80 and 443). |
| `web` | The web app, at `https://app.example.com` |
| `api` | The API, at `https://api.example.com` |
| `notification` | Sends the emails, through your mail provider |
| `postgres` | The database |
| `redis`, `rabbitmq` | Rate limits, and the queue the emails go through |
| `backup` | A dump of the database every night, keeping the last 7 |

Every service restarts by itself after a crash or a reboot. Each service's logs are capped at 50 MB.

## What you need

- **A Linux server** with [Docker Engine](https://docs.docker.com/engine/install/) and its Compose plugin (2.20 or newer), plus `git`, `openssl` and `curl`.
  - 2 GB of memory: the whole install uses about 1.1 GB.
  - 2 CPUs and 20 GB of disk.
- **Two domain names pointing to the server**, one for the web app and one for the API, such as `app.example.com` and `api.example.com`. Use two names under the same domain: the login cookie then stays first-party, which Safari requires.
- **Ports 80 and 443 open** to the internet, so Caddy can get the certificates.
- **A mail provider's SMTP login** with STARTTLS, usually on port 587: Amazon SES, Postmark, Mailgun, your Google Workspace, and so on. To keep your emails out of spam, set up SPF and DKIM for the sender's domain, as your provider explains.

## Install

```bash
git clone --branch v2.0.0 --depth 1 https://github.com/shubranshugupta/authentication.git authcore
cd authcore/deploy/compose
./setup.sh
```

`setup.sh` asks for:
- your two domains;
- an email for Let's Encrypt's notices;
- your app's name;
- your mail server's details;
- the emails of your admins.

Then it:
1. writes `.env`, with new random passwords and keys, and makes the access tokens' signing key in `secrets/`;
2. builds AuthCore's images from the code you cloned, which takes about 10 minutes the first time;
3. starts everything, and sets up RabbitMQ's users;
4. runs `./check.sh`, which checks the whole install.

**Then open `https://app.example.com` and sign up with one of the admin emails.** That verification email is also your test that email works.

`setup.sh` is safe to run again. It keeps `.env` and the keys, rebuilds the images if the code changed, starts whatever isn't running, and sets up RabbitMQ's users again.

**Using published images instead of building them:** if you [publish AuthCore's images](../../README.md#published-images) to Docker Hub, run `AUTHCORE_IMAGE=you/authcore ./setup.sh`, with your repository's name. Any name with a slash is pulled instead of built. On an existing install, set `AUTHCORE_IMAGE` in `.env` and run `docker compose up -d`.

## Keep these safe

- **`.env`** holds every password and key. Keep a copy somewhere safe, apart from the server, such as a password manager. Without its `TOTP_ENCRYPTION_KEY`, a restored database is of little use: nobody's two-factor codes would work.
- **`secrets/signing-key.pem`** signs the access tokens. If it's lost, make a new one: users only need to log in again.

## Day to day

Run these in this folder:

| To | Run |
|---|---|
| Check everything (services, HTTPS, certificates, emails, backups, disk) | `./check.sh` |
| See what runs | `docker compose ps` |
| Read a service's log | `docker compose logs -f api` (or `notification`, `caddy`, ...) |
| Restart a service | `docker compose restart api` |
| Apply a change to `.env` | `docker compose up -d` |
| Stop everything (keeps the data) | `docker compose down` |

**Monitoring:**
- Point a free uptime checker, such as UptimeRobot or Better Stack, at `https://api.example.com/health`. It answers `200` while the API and its database are up.
- Run `./check.sh` daily from cron. It exits with 1 when something is wrong:

```cron
0 8 * * * cd /path/to/authcore/deploy/compose && ./check.sh > /tmp/authcore-check.log 2>&1 || mail -s "AuthCore check failed" you@example.com < /tmp/authcore-check.log
```

**When emails don't arrive:**
1. `./check.sh` shows whether the mail server answers, and whether emails are waiting or have failed.
2. `docker compose logs notification` shows why.
3. The [runbook](../../notification-service/RUNBOOK.md) covers the rest.

## Updating

Read the release notes first, then take a backup: `docker compose exec backup backup now`.

**With images built here** (the default), move to the new release's code and run `setup.sh` again. It rebuilds the images and restarts what changed:

```bash
git fetch --tags
git checkout v2.0.1
./setup.sh
```

**With published images:**

```bash
docker compose pull       # the newest 2.0.x images
docker compose up -d
./check.sh
```

To move to a new minor version, such as 2.1, set `AUTHCORE_VERSION=2.1` in `.env` first. When this folder itself changes in a release, also check out the release's tag, as above.

Either way, the database is updated when the API starts.

## Backups

**When they run:** the `backup` service dumps the database every night at `BACKUP_TIME` (UTC, `02:30` by default) into `backups/`, and keeps the newest `BACKUP_KEEP` (7).

**What's in them:** the whole database, meaning accounts, two-factor settings, sessions, and the emails waiting in the outbox. Redis and RabbitMQ aren't backed up: they only hold rate limits and emails on their way out.

**Copy them off the server.** A backup on the same disk is lost with it. For example, every morning:

```cron
0 4 * * * rsync -a /path/to/authcore/deploy/compose/backups/ backup-host:authcore/
```

**Take one now:** `docker compose exec backup backup now`.

**Restore one:**

```bash
./restore.sh backups/auth-2027-01-15T023000Z.dump
```

It asks first, then:
1. takes a backup of the database as it is, so the restore can be undone;
2. stops the API, replaces the database, and starts the API again.

Everything after the backup is lost, and users log in again.

## Your brand

Put your files in `brand/`. Set the matching names in `.env`, then run `docker compose up -d`.

| What | Setting |
|---|---|
| Your app's name, everywhere | `APP_NAME=Acme` |
| The web app's logo | `LOGO_URL=/brand/logo.png` |
| The emails' logo (PNG or JPEG, at most 1 MB) | `EMAIL_LOGO_PATH=/brand/logo.png` |
| Your own email templates | `TEMPLATES_PATH=/brand/templates`; see the [templates guide](../../notification-service/TEMPLATES.md) |

The files must be readable by everyone (`chmod 644`), because the services run as their own users.

## Settings

Every setting is in `.env`, with a comment saying what it's for. That includes Google sign-in, the CAPTCHA on sign-up, the backup time, and each Java service's memory.

After a change, run `docker compose up -d`: only the services whose settings changed restart. For anything `.env` can't change, create a `compose.override.yml` next to `compose.yml`. Docker Compose reads it automatically, and updates leave it alone.

**Changing a password or key** that `setup.sh` made:

| Setting | How |
|---|---|
| `RABBITMQ_API_PASSWORD`, `RABBITMQ_NOTIFICATION_PASSWORD`, `REDIS_PASSWORD`, `JWT_SECRET_KEY` | Change it in `.env`, then run `./setup.sh`. A new `JWT_SECRET_KEY` interrupts logins that are halfway through, and makes the codes and links already emailed stop working: users ask for new ones. |
| `DB_PASSWORD` | First `docker compose exec postgres psql -U auth -c "ALTER USER auth PASSWORD 'new-password'"`, then change it in `.env` and run `docker compose up -d`. |
| `RABBITMQ_ADMIN_PASSWORD` | `docker compose exec rabbitmq rabbitmqctl change_password admin 'new-password'`, then change it in `.env`. |
| `NOTIFICATION_PAYLOAD_KEY` | Follow [the runbook](../../notification-service/RUNBOOK.md#changing-notification_payload_key), so no email waiting in the queue is lost. |
| `TOTP_ENCRYPTION_KEY` | **Never.** Everyone's two-factor codes would stop working. |

**Rotating the signing key:**
1. Make a new key: `openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out secrets/signing-key-2.pem && chmod 644 secrets/signing-key-2.pem`.
2. Mount it in `compose.override.yml`:

```yaml
services:
  api:
    volumes:
      - ./secrets/signing-key-2.pem:/run/secrets/signing-key-2.pem:ro
```

3. Put it first in `.env`: `JWT_SIGNING_KEYS=/run/secrets/signing-key-2.pem,/run/secrets/signing-key.pem`.
4. Run `docker compose up -d`.

The [backend README](../../backend/README.md#signing-keys) says when the old key can go.

**RabbitMQ's web UI** is only on the server itself. Reach it through SSH with `ssh -L 15672:localhost:15672 your-server`, then open http://localhost:15672 and log in as `admin` with `RABBITMQ_ADMIN_PASSWORD`.

## When something's wrong

- **No certificate, or the browser warns:**
  - Both domains must point to this server, and ports 80 and 443 must be open.
  - `docker compose logs caddy` says what Let's Encrypt answered.
  - Caddy tries again by itself. Let's Encrypt limits repeated failures, so fix the cause before restarting it again and again.
- **The API doesn't start:** `docker compose logs api`. It names every setting that's missing or wrong.
- **Lost the RabbitMQ volume, or emails stopped after moving servers:** run `./setup.sh` again to set up RabbitMQ's users.

**Remove everything**, including the data: `docker compose down -v`. Keep a backup first.
