package com.authcore.auth;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.ResultActions;

import com.authcore.auth.support.IntegrationTest;

import jakarta.servlet.http.Cookie;

/**
 * What the web app needs from the API: the user's role and whether they have a password in
 * their profile, and refresh and logout refusing other sites' pages (CSRF), through CORS.
 */
class FrontendSupportTests extends IntegrationTest {
    private static final String WEB_APP = "http://localhost:3000"; // in CORS_ALLOWED_ORIGINS by default
    private static final String OTHER_SITE = "https://evil.example";

    // ---- the profile ---------------------------------------------------------------------

    @Test
    void theProfileHasTheRoleAndThatThereIsAPassword() throws Exception {
        String token = registerVerifiedUserAndLogin(uniqueEmail());

        getProfile(token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("USER"))
                .andExpect(jsonPath("$.hasPassword").value(true));
    }

    @Test
    void anAdminsProfileSaysAdmin() throws Exception {
        // auth.admin-emails in application-test.yml; this class's own, see there.
        String email = "third-admin@authcore.test";
        jdbc.update("delete from users where email = ?", email);

        getProfile(registerVerifiedUserAndLogin(email)).andExpect(jsonPath("$.role").value("ADMIN"));
    }

    // ---- CSRF: refresh and logout go by a cookie, so only the web app may send them --------
    // CORS does it (SecurityConfig): a request whose Origin isn't in CORS_ALLOWED_ORIGINS is
    // refused with 403 before any controller runs.

    @Test
    void refreshFromAnotherSiteIsRefusedAndTheCookieKeepsWorking() throws Exception {
        Cookie cookie = loggedIn();

        refreshFrom(OTHER_SITE, cookie)
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
        // Not used up: the real web app can still refresh with it.
        refreshFrom(WEB_APP, cookie).andExpect(status().isOk()).andExpect(jsonPath("$.accessToken").isNotEmpty());
    }

    @Test
    void refreshWorksFromTheWebAppTheApiItselfAndWithoutAnOrigin() throws Exception {
        Cookie cookie = loggedIn();
        cookie = next(refreshFrom(WEB_APP, cookie));
        // Spelled differently, still the same origin.
        cookie = next(refreshFrom("HTTP://LOCALHOST:3000/", cookie));
        // The API's own page (Swagger UI); MockMvc requests go to http://localhost.
        cookie = next(refreshFrom("http://localhost", cookie));
        // Scripts and apps send no Origin.
        refresh(cookie).andExpect(status().isOk());
    }

    @Test
    void anOpaqueOrAnotherPortsOriginIsRefused() throws Exception {
        Cookie cookie = loggedIn();
        refreshFrom("null", cookie).andExpect(status().isForbidden());
        refreshFrom("http://localhost:4000", cookie).andExpect(status().isForbidden());
        refreshFrom("http://localhost:3000.evil.example", cookie).andExpect(status().isForbidden());
    }

    @Test
    void logoutFromAnotherSiteIsRefusedAndTheSessionGoesOn() throws Exception {
        Cookie cookie = loggedIn();

        mvc.perform(post("/api/v1/auth/logout").cookie(cookie).header(HttpHeaders.ORIGIN, OTHER_SITE))
                .andExpect(status().isForbidden());
        cookie = next(refreshFrom(WEB_APP, cookie));

        mvc.perform(post("/api/v1/auth/logout").cookie(cookie).header(HttpHeaders.ORIGIN, WEB_APP))
                .andExpect(status().isOk());
        refreshFrom(WEB_APP, cookie).andExpect(status().isUnauthorized());
    }

    /** The times its pages mention, so they stay right if auth.lifetimes changes. */
    @Test
    void theWebAppIsToldTheLifetimesItsPagesMention() throws Exception {
        mvc.perform(get("/api/v1/auth/settings"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lifetimes.verificationLink").value("PT24H"))
                .andExpect(jsonPath("$.lifetimes.passwordResetCode").value("PT15M"))
                .andExpect(jsonPath("$.lifetimes.accountDeletionCode").value("PT10M"))
                .andExpect(jsonPath("$.lifetimes.emailChangeCode").value("PT15M"))
                .andExpect(jsonPath("$.lifetimes.emailChangeUndoLink").value("P7D"))
                .andExpect(jsonPath("$.lifetimes.sessionIdle").value("P7D"))
                .andExpect(jsonPath("$.lifetimes.sessionMax").value("P30D"));
    }

    @Test
    void anotherSiteCantUseAnyEndpointThroughABrowser() throws Exception {
        mvc.perform(post("/api/v1/auth/login").header(HttpHeaders.ORIGIN, OTHER_SITE)
                .contentType("application/json").content("{\"email\": \"nobody@example.com\", \"password\": \"x\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/auth/settings").header(HttpHeaders.ORIGIN, OTHER_SITE)).andExpect(status().isForbidden());
        // The web app can.
        mvc.perform(get("/api/v1/auth/settings").header(HttpHeaders.ORIGIN, WEB_APP)).andExpect(status().isOk());
    }

    private Cookie loggedIn() throws Exception {
        String email = uniqueEmail();
        registerVerifiedUserAndLogin(email);
        return refreshCookie(email, PASSWORD);
    }

    private ResultActions refreshFrom(String origin, Cookie cookie) throws Exception {
        return mvc.perform(post("/api/v1/auth/refresh").cookie(cookie).header(HttpHeaders.ORIGIN, origin));
    }

    private static Cookie next(ResultActions refresh) throws Exception {
        Cookie next = refresh.andExpect(status().isOk()).andReturn().getResponse().getCookie("refreshToken");
        if (next == null)
            throw new AssertionError("refresh did not set a refreshToken cookie");
        return next;
    }
}
