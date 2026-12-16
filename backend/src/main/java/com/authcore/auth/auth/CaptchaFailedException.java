package com.authcore.auth.auth;

/** The CAPTCHA token is missing, expired, used before or fake (CAPTCHA_FAILED). */
public class CaptchaFailedException extends RuntimeException {
    public CaptchaFailedException(String message) {
        super(message);
    }
}
