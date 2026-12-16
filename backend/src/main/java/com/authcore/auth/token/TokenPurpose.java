package com.authcore.auth.token;

import java.time.Duration;

import org.jspecify.annotations.Nullable;

import com.authcore.auth.common.AuthConfigProperties.LifetimesConfigProperties;

/**
 * Everything a one-time token can be for. A new purpose needs a constant here and an
 * email template, nothing else.
 */
public enum TokenPurpose {
    EMAIL_VERIFICATION("/verify-email", "Verify Email", "verify_registration_email"),
    PASSWORD_RESET(null, "Password Reset", "password_reset_email"),
    ACCOUNT_DELETION(null, "Delete Account", "delete_account_email"),
    /** Sent to the new address, which it confirms. */
    EMAIL_CHANGE(null, "Confirm your new %s email", "change_email_email"),
    /** Sent to the old address, which it changes the account back to. */
    EMAIL_CHANGE_UNDO("/undo-email-change", "Your %s email was changed", "email_changed_email"),
    /**
     * Not emailed: after signing in with Google, the browser is sent to this page of the web
     * app with it, and the app exchanges it for tokens. Short, since it's in a URL.
     */
    SOCIAL_LOGIN("/login/google", null, null);

    /** The page of the web app the link opens. Without one, the email shows a code to type in. */
    final @Nullable String page;
    /** Null for one that isn't emailed. "%s" is APP_NAME. */
    private final @Nullable String emailSubject;
    final @Nullable String emailTemplate;

    TokenPurpose(@Nullable String page, @Nullable String emailSubject, @Nullable String emailTemplate) {
        this.page = page;
        this.emailSubject = emailSubject;
        this.emailTemplate = emailTemplate;
    }

    /** How long a token for this purpose works: auth.lifetimes in application.yml. */
    public Duration validFor(LifetimesConfigProperties lifetimes) {
        return switch (this) {
            case EMAIL_VERIFICATION -> lifetimes.getVerificationLink();
            case PASSWORD_RESET -> lifetimes.getPasswordResetCode();
            case ACCOUNT_DELETION -> lifetimes.getAccountDeletionCode();
            case EMAIL_CHANGE -> lifetimes.getEmailChangeCode();
            case EMAIL_CHANGE_UNDO -> lifetimes.getEmailChangeUndoLink();
            case SOCIAL_LOGIN -> lifetimes.getGoogleSignInHandover();
        };
    }

    /** The email's subject, e.g. "Confirm your new Acme email". */
    String emailSubject(String appName) {
        return String.valueOf(emailSubject).formatted(appName);
    }

    boolean isLink() {
        return page != null;
    }

    /**
     * For emails and pages, e.g. "7 days", "24 hours", "90 minutes" or "1 minute": in the
     * largest unit it's a whole number of, and in hours up to a day, as people say it.
     */
    public static String inWords(Duration lifetime) {
        long seconds = lifetime.toSeconds();
        if (seconds % 86400 == 0 && seconds > 86400)
            return plural(seconds / 86400, "day");
        if (seconds % 3600 == 0)
            return plural(seconds / 3600, "hour");
        if (seconds % 60 == 0)
            return plural(seconds / 60, "minute");
        return plural(seconds, "second");
    }

    private static String plural(long amount, String unit) {
        return amount + " " + unit + (amount == 1 ? "" : "s");
    }
}
