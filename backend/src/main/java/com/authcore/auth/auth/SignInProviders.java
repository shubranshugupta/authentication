package com.authcore.auth.auth;

/**
 * The ways to sign in besides a password ({@code GET /api/v1/auth/providers}), so the web
 * app's login page shows only the buttons that work.
 *
 * @param google whether "Sign in with Google" is set up (GOOGLE_CLIENT_ID)
 */
public record SignInProviders(boolean google) {
}
