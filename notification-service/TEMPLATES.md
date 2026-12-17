# Email templates

The notification service sends 6 emails. Each has a built-in template. To change one, replace its template with your own. You don't need to change any code.

The emails show your app's name (`APP_NAME`) and your logo (`EMAIL_LOGO_PATH`) whether or not you replace any templates. This guide is for when you want to change more than that, such as the wording, the layout or the colours.

## Replace a template

1. Copy the built-in template from [src/main/resources/templates/](src/main/resources/templates/) and edit it. Keep its file name.
2. Put the file in a folder, and mount that folder into the notification service's container.
3. Set `TEMPLATES_PATH` to the folder's path inside the container.
4. Restart the service. Templates are read when it starts.

With Docker Compose:

```yaml
notification:
  environment:
    TEMPLATES_PATH: /brand/templates
    EMAIL_LOGO_PATH: /brand/logo.png
  volumes:
    - ./brand:/brand:ro
```

You only add the templates you want to change. Every email without a file in the folder uses the built-in template.

**Checks at startup.** The service checks the folder when it starts, so a mistake shows up then rather than as emails that fail later. Startup stops with a message naming the file if:
- a file's name isn't one of the 6 below (for example a typo, `password_rest_email.html`, which would otherwise never be used);
- a file can't be rendered (for example a Thymeleaf expression with a mistake in it).

Files that don't end in `.html` are ignored, so you can keep images or notes in the same folder.

## The templates

Templates are [Thymeleaf](https://www.thymeleaf.org/doc/tutorials/3.1/usingthymeleaf.html) HTML files. Each one receives the values in its row. The subject isn't in the template: the auth service sets it.

| Template | Sent when | Values |
|---|---|---|
| `verify_registration_email` | Someone signs up. | `firstName`, `lastName`, `token` (the link to verify the email), `validFor`, `frontendUrl` |
| `password_reset_email` | Someone asks to reset their password. | `firstName`, `lastName`, `token` (an 8-digit code), `validFor`, `frontendUrl` |
| `delete_account_email` | Someone asks to delete their account. | `firstName`, `lastName`, `token` (an 8-digit code), `validFor`, `frontendUrl` |
| `change_email_email` | Someone asks to change their email. Sent to the new address. | `firstName`, `lastName`, `token` (an 8-digit code), `validFor`, `frontendUrl` |
| `email_changed_email` | The email was changed. Sent to the old address. | `firstName`, `lastName`, `newEmail` (partly hidden, e.g. `j***@example.com`), `token` (the link that changes it back), `validFor`, `when`, `ip`, `device`, `frontendUrl` |
| `security_alert_email` | Something changed in an account's security: a new sign-in, a password change or reset, two-factor authentication turned on or off, and others. | `firstName`, `lastName`, `heading`, `message`, `advice`, `when`, `ip`, `device`, `frontendUrl` |

**Every template also receives:**
- `appName`: your app's name, from `APP_NAME`;
- the logo, which you show with `<img src="cid:logo" th:alt="${appName}">`.

**What the values look like:**
- `lastName` can be empty.
- `validFor` reads like "15 minutes" or "24 hours", and follows the lifetimes in the auth service's `application.yml`.
- `when` reads like "16 December 2026, 10:00 UTC".
- `frontendUrl` is your web app's address.

[contracts/email/](../contracts/email/) has a sample message for each template, with real values.

## Writing your own

A minimal password reset template:

```html
<!DOCTYPE html>
<html xmlns:th="https://www.thymeleaf.org">
<body>
  <img src="cid:logo" th:alt="${appName}" width="48">
  <p>Hi [[${firstName}]],</p>
  <p>Your [[${appName}]] password reset code is <strong>[[${token}]]</strong>.
     It works for [[${validFor}]].</p>
  <p>If you didn't ask for this, you can ignore this email.</p>
</body>
</html>
```

**Tips:**
- **Show values with `[[${...}]]` or `th:text`.** Both escape the value, so a user can't put HTML into your email through their name. Don't use `th:utext` or `[(${...})]`, which don't escape.
- **Write the styles inline** (`style="..."`), as the built-in templates do. Many mail apps ignore `<style>` blocks.
- **Images from your own website** work too. Some mail apps hide them until the reader allows them, which is why the logo is embedded instead.
- **The plain-text version is made for you.** Every email also has a plain-text part, written from your HTML: spam filters score HTML-only emails worse, and some mail apps show only the text. Headings and paragraphs become paragraphs, a table's rows become lines, and a link becomes its text with its address after it, such as `Reset your password <https://...>`. Images, styles and anything hidden with `display: none` (like the preview text) are left out. So give every button and link readable text, and don't hide words the reader needs.
- **Only mount templates your company wrote.** A template can contain expressions that run inside the service.
