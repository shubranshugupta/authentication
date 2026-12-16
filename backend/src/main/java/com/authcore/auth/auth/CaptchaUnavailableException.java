package com.authcore.auth.auth;

/** The CAPTCHA provider couldn't check a token (CAPTCHA_UNAVAILABLE). */
public class CaptchaUnavailableException extends RuntimeException {
    public CaptchaUnavailableException(String message) {
        super(message);
    }
}
