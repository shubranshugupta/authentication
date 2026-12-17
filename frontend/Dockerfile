# syntax=docker/dockerfile:1
#
# The web app as a container image:
#   docker build -t authcore-web .
#   docker run -p 3000:8080 -e API_URL=https://api.example.com authcore-web
#
# nginx serves the built files on port 8080, as a user without root. API_URL, the API's
# public address, is read when the container starts, so one image works with any API.
# So are APP_NAME, LOGO_URL and CAPTCHA_ENABLED (see README.md).
# The backend's FRONTEND_URL and CORS_ALLOWED_ORIGINS must name the address this app is
# served at (see README.md).
#
# Lint, typecheck and tests don't run here: CI runs them before building.

# ---- build ----
# On the builder's own platform, even for another one: the built files are the same on
# every platform, so an arm64 image doesn't need Node to run under emulation.
# Exact versions, so a build can be repeated; Dependabot proposes the updates.
FROM --platform=$BUILDPLATFORM node:24.24.0-alpine3.25 AS build
WORKDIR /build

# Dependencies first: they change less often than the code, so this layer stays cached.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# Every tsconfig that tsconfig.json references: Vite reads them all.
COPY index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json tsconfig.e2e.json ./
COPY public/ public/
COPY src/ src/
RUN npx vite build

# The Content Security Policy allows the inline theme script in index.html by its hash.
# Work it out from the built file, so the policy can't fall out of step with the script.
COPY docker/ docker/
RUN HASH="$(node -e " \
      const html = require('fs').readFileSync('dist/index.html', 'utf8'); \
      const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]; \
      if (inline.length !== 1) throw new Error('expected one inline script, found ' + inline.length); \
      console.log('sha256-' + require('crypto').createHash('sha256').update(inline[0][1]).digest('base64'))")" \
    && sed -i "s|__THEME_SCRIPT_HASH__|$HASH|" docker/security-headers.inc.template \
    && grep -q "$HASH" docker/security-headers.inc.template

# ---- run ----
# nginx's stable line (even minor version), as an exact version.
FROM nginxinc/nginx-unprivileged:1.30.6-alpine3.24

# When the container starts, the script writes /config.js and works out the values nginx
# then fills in these templates (see the script).
COPY --chmod=755 docker/18-authcore-config.envsh /docker-entrypoint.d/
COPY --from=build /build/docker/default.conf.template /build/docker/security-headers.inc.template /etc/nginx/templates/
COPY --from=build /build/dist/ /usr/share/nginx/html/

# Empty means the app stops with a message saying the API address is missing.
ENV API_URL=""
# The company's name and logo (an https:// address, or a path to a file mounted under
# /usr/share/nginx/html). CAPTCHA_ENABLED=true when the backend has CAPTCHA_SECRET_KEY set,
# so the Content Security Policy lets Cloudflare Turnstile load.
ENV APP_NAME="" LOGO_URL="" CAPTCHA_ENABLED="false"
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
