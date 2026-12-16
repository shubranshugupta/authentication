package com.authcore.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;

import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

import com.authcore.auth.support.IntegrationTest;
import com.authcore.auth.token.TokenPurpose;

import io.jsonwebtoken.Claims;
import jakarta.servlet.http.Cookie;

/**
 * Every lifetime is a setting (auth.lifetimes in application.yml): changed ones take effect,
 * and the emails and the web app's settings say the new times. The defaults are tested
 * where each thing is (OneTimeTokenTests, SessionTests, FrontendSupportTests...).
 */
@TestPropertySource(properties = {
        "auth.lifetimes.access-token=2m",
        "auth.lifetimes.session-idle=2d",
        "auth.lifetimes.session-max=3d",
        "auth.lifetimes.verification-link=48h",
        "auth.lifetimes.password-reset-code=90m",
        "auth.lifetimes.email-change-undo-link=14d" })
class LifetimeSettingsTests extends IntegrationTest {

    @Test
    void accessTokensLastTheirSetLifetime() throws Exception {
        Claims claims = claims(registerVerifiedUserAndLogin(uniqueEmail()));

        assertThat(Duration.between(claims.getIssuedAt().toInstant(), claims.getExpiration().toInstant()))
                .isEqualTo(Duration.ofMinutes(2));
    }

    @Test
    void sessionsLastTheirSetIdleLifetime() throws Exception {
        String email = uniqueEmail();
        registerVerifiedUserAndLogin(email);

        Cookie refresh = refreshCookie(email, PASSWORD);

        assertThat(refresh.getMaxAge()).isEqualTo(2 * 24 * 60 * 60);
    }

    @Test
    void emailedCodesAndLinksLastTheirSetLifetimeAndSaySo() throws Exception {
        String email = uniqueEmail();
        registerVerifiedUserAndLogin(email);
        requestPasswordReset(email).andExpect(status().isOk());

        assertThat(lifetime(email, TokenPurpose.EMAIL_VERIFICATION)).isEqualTo(Duration.ofHours(48));
        assertThat(lifetime(email, TokenPurpose.PASSWORD_RESET)).isEqualTo(Duration.ofMinutes(90));
        assertThat(htmlBody(awaitEmail(email, "Verify Email"))).contains("valid for 2 days");
        assertThat(htmlBody(awaitEmail(email, "Password Reset"))).contains("valid for 90 minutes");
    }

    @Test
    void theWebAppIsToldTheSetTimes() throws Exception {
        mvc.perform(get("/api/v1/auth/settings"))
                .andExpect(jsonPath("$.lifetimes.verificationLink").value("P2D"))
                .andExpect(jsonPath("$.lifetimes.passwordResetCode").value("PT1H30M"))
                .andExpect(jsonPath("$.lifetimes.emailChangeUndoLink").value("P14D"))
                .andExpect(jsonPath("$.lifetimes.sessionIdle").value("P2D"))
                .andExpect(jsonPath("$.lifetimes.sessionMax").value("P3D"))
                // Not changed here: the default.
                .andExpect(jsonPath("$.lifetimes.accountDeletionCode").value("PT10M"));
    }

    private Duration lifetime(String email, TokenPurpose purpose) {
        return jdbc.queryForObject("select issued_at, expires_at from one_time_tokens where user_id = ? and purpose = ?",
                (rs, n) -> Duration.between(rs.getTimestamp("issued_at").toInstant(),
                        rs.getTimestamp("expires_at").toInstant()),
                user(email).getId(), purpose.name());
    }
}
