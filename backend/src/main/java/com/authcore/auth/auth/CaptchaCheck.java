package com.authcore.auth.auth;

import java.net.http.HttpClient;
import java.util.List;
import java.util.Set;

import org.jspecify.annotations.Nullable;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import com.authcore.auth.common.AuthConfigProperties;
import com.authcore.auth.common.AuthConfigProperties.CaptchaConfigProperties;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import lombok.extern.slf4j.Slf4j;

/**
 * The CAPTCHA on the registration form: Cloudflare Turnstile. The web app shows the widget,
 * which gives it a token; this asks Cloudflare whether the token is genuine before an
 * account is made. A token works once, for 5 minutes.
 *
 * <p>When Cloudflare can't be asked, registration is refused (CAPTCHA_UNAVAILABLE) rather
 * than let through: otherwise bots would get in whenever the check is down.
 */
@Slf4j
@Component
public class CaptchaCheck {
    /** Cloudflare's answers that mean our settings are wrong, not the visitor's token. */
    private static final Set<String> OUR_MISTAKES = Set.of("missing-input-secret", "invalid-input-secret",
            "internal-error");

    private final CaptchaConfigProperties settings;
    private final RestClient http;

    public CaptchaCheck(AuthConfigProperties properties, Environment environment) {
        this.settings = properties.getCaptcha();
        JdkClientHttpRequestFactory requests = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(settings.getTimeout()).build());
        requests.setReadTimeout(settings.getTimeout());
        this.http = RestClient.builder().requestFactory(requests).build();
        if (!settings.isEnabled() && environment.acceptsProfiles(Profiles.of("prod")))
            log.warn("The CAPTCHA is off (CAPTCHA_SECRET_KEY is empty): bots can register accounts");
    }

    public boolean isEnabled() {
        return settings.isEnabled();
    }

    /** The key the web app shows the widget with; null while the CAPTCHA is off. */
    public @Nullable String siteKey() {
        return isEnabled() ? settings.getSiteKey() : null;
    }

    /**
     * Nothing happens while the CAPTCHA is off.
     *
     * @param token the widget's token from the registration form
     * @param ip    the visitor's address, which Cloudflare compares with the widget's
     * @throws CaptchaFailedException      if the token isn't genuine
     * @throws CaptchaUnavailableException if Cloudflare couldn't be asked
     */
    public void check(@Nullable String token, String ip) {
        if (!isEnabled())
            return;
        if (!StringUtils.hasText(token))
            throw new CaptchaFailedException("Complete the CAPTCHA, then try again.");

        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("secret", settings.getSecretKey());
        form.add("response", token);
        form.add("remoteip", ip);
        Answer answer;
        try {
            answer = http.post().uri(settings.getVerifyUrl()).contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form).retrieve().body(Answer.class);
        } catch (RestClientException e) {
            log.warn("The CAPTCHA couldn't be checked: {}", e.getMessage());
            throw unavailable();
        }
        if (answer == null)
            throw unavailable();
        if (answer.success())
            return;

        List<String> errors = answer.errorCodes() == null ? List.of() : answer.errorCodes();
        if (errors.stream().anyMatch(OUR_MISTAKES::contains)) {
            log.error("Cloudflare refused the CAPTCHA check: {}. Check CAPTCHA_SECRET_KEY.", errors);
            throw unavailable();
        }
        log.info("A CAPTCHA token was refused: {}", errors);
        throw new CaptchaFailedException("The CAPTCHA check failed. Complete it again, then try again.");
    }

    private static CaptchaUnavailableException unavailable() {
        return new CaptchaUnavailableException("The CAPTCHA can't be checked right now. Try again in a minute.");
    }

    /** Cloudflare's answer; it has more fields, which aren't needed. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    record Answer(boolean success, @JsonProperty("error-codes") @Nullable List<String> errorCodes) {
    }
}
