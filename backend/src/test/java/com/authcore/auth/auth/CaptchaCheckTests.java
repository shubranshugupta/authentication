package com.authcore.auth.auth;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.mock.env.MockEnvironment;

import com.authcore.auth.common.AuthConfigProperties;

/** The warning in production when registration has no CAPTCHA. */
@ExtendWith(OutputCaptureExtension.class)
class CaptchaCheckTests {
    private static final String WARNING = "The CAPTCHA is off (CAPTCHA_SECRET_KEY is empty)";

    @Test
    void warnsInProductionWhenTheCaptchaIsOff(CapturedOutput output) {
        new CaptchaCheck(new AuthConfigProperties(), environment("prod"));
        assertThat(output).contains(WARNING);
    }

    @Test
    void staysQuietWithTheCaptchaOnOrInDevelopment(CapturedOutput output) {
        AuthConfigProperties on = new AuthConfigProperties();
        on.getCaptcha().setSiteKey("site-key");
        on.getCaptcha().setSecretKey("secret-key");
        new CaptchaCheck(on, environment("prod"));
        new CaptchaCheck(new AuthConfigProperties(), environment("dev"));
        assertThat(output).doesNotContain(WARNING);
    }

    private static MockEnvironment environment(String profile) {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles(profile);
        return environment;
    }
}
