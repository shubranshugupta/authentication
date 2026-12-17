# Customising AuthCore

Make AuthCore look like your app, and decide who can sign up, with settings and files only: no code changes, so updating stays a matter of new images.

**With the [install kit](../deploy/compose/README.md),** put the settings below in `.env`, your files in `brand/`, and run `docker compose up -d`. Without it, set them on the services named, as [Every setting](configuration.md) lists.

## Contents

- [Your app's name](#your-apps-name)
- [Your logo](#your-logo)
- [Your emails](#your-emails)
- [Who can sign up](#who-can-sign-up)
- [Admins](#admins)
- [How long things last](#how-long-things-last)
- [What can't be changed](#what-cant-be-changed)

## Your app's name

Set `APP_NAME` on all three services, e.g. `APP_NAME=Acme`. It names your app:
- in the web app: the header, the tab's title, and every page that names the app;
- in the emails: the text, the subjects, and the sender's name;
- in authenticator apps, next to the user's email;
- in the API docs' title.

At most 64 characters.

Authenticator apps keep the name they were given when two-factor authentication was set up. Users who set it up before a change see the old name, and their codes still work.

## Your logo

**In the web app:** `LOGO_URL`, on the web app. It's shown next to the name, and as the tab's icon. A square image looks best.
- **With the install kit:** put the file in `brand/`, e.g. `brand/logo.png`, and set `LOGO_URL=/brand/logo.png`.
- **Without it:** mount a folder under `/usr/share/nginx/html` in the web app's container, e.g. `-v ./brand:/usr/share/nginx/html/brand:ro`, and set the same. An `https://` address works too: the web app allows that host in its Content Security Policy.

**In the emails:** `EMAIL_LOGO_PATH`, on the notification service: a PNG or JPEG file, at most 1 MB, at the top of every email. It's embedded in the email rather than linked, because many mail apps block images from other hosts.
- **With the install kit:** `EMAIL_LOGO_PATH=/brand/logo.png`.
- **Without it:** mount the file into the notification service's container, and give its path there.

The files must be readable by everyone (`chmod 644`): the services run as their own users. A logo that can't be read stops the notification service at startup, with a message saying why.

## Your emails

AuthCore sends 6 emails: the email verification, the codes for a password reset, an account deletion and an email change, the undo link after an email change, and the security alerts. Each has a built-in template, which uses your name and logo.

To change more than that, such as the wording, the layout or the colours, replace templates with your own. Set `TEMPLATES_PATH` to a folder of them, mounted into the notification service (`/brand/templates` with the install kit). A template with the same name as a built-in one replaces it; the others stay built in. [TEMPLATES.md](../notification-service/TEMPLATES.md) explains each template, the values it gets, and how to write one.

The subjects aren't in the templates: the API sets them, with your app's name in them.

## Who can sign up

**Anyone can register,** with any email address, and must verify it before logging in.

**A CAPTCHA keeps bots out.** It uses [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/), which most people pass without doing anything:
1. In Cloudflare's dashboard, add a Turnstile widget for your web app's domain.
2. Set its keys on the API: `CAPTCHA_SITE_KEY` and `CAPTCHA_SECRET_KEY`.
3. Set `CAPTCHA_ENABLED=true` on the web app, so it can load Turnstile.

The registration form then shows the widget, and the API refuses a registration without a valid token. Signing in with Google needs no CAPTCHA: Google has checked the person already. The [backend README](../backend/README.md#the-captcha-on-registration) has the details.

**Sign in with Google** is on once you set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the API: the login and registration pages then show the button. See [Sign in with Google](../backend/README.md#sign-in-with-google) for creating the client at Google.

**Two-factor authentication** is optional, turned on by each user on their security page.

## Admins

List the first admins' emails in `AUTH_ADMIN_EMAILS` on the API, separated by commas. A listed email becomes an admin when it registers, or at the next start if it's registered already. Admins can then make other users admins in the admin pages.

While an email is listed, its user can't be demoted. Taking it off the list doesn't demote anyone.

## How long things last

Every lifetime, from the access token's 15 minutes to the email change's 7-day undo link, is a setting: see [Lifetimes](configuration.md#lifetimes). The emails and the web app's pages say them as they're set.

With the install kit, put them in a `compose.override.yml` next to `compose.yml`, which updates leave alone:

```yaml
services:
  api:
    environment:
      AUTH_LIFETIMES_ACCESSTOKEN: 10m
      AUTH_LIFETIMES_SESSIONMAX: 14d
```

Then run `docker compose up -d`. The API doesn't start if a lifetime is 0, or if a session could stay unused longer than it lasts at most.

## What can't be changed

These are fixed in this version:
- **The password rules:** at least 12 characters, at most 72 bytes.
- **The roles:** `USER` and `ADMIN`.
- **The profile:** first name, last name and email.
- **The ways to sign in:** a password, or Google.
- **The colours** of the web app. Your own email templates can use any.
- **The language:** English.
