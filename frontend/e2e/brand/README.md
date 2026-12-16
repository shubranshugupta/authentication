# The brand of the branded end-to-end run

CI runs the end-to-end tests a second way, as a company with its own brand would run AuthCore
(see `.github/workflows/ci.yml`, the "Branded" run, and `branding.e2e.ts`):

- `logo.png`: the logo, in the web app (`LOGO_URL`) and in the emails (`EMAIL_LOGO_PATH`);
- `templates/`: a replaced email template (`TEMPLATES_PATH`).
