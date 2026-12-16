package com.authcore.notification.email;

/**
 * EMAIL_LOGO_PATH or TEMPLATES_PATH can't be used. Stops the startup, with what to fix
 * (BrandingFailureAnalyzer), rather than failing emails later.
 */
public class InvalidBrandingException extends RuntimeException {
    private final String setting;
    private final String fix;

    public InvalidBrandingException(String setting, String problem, String fix) {
        super(setting + ": " + problem);
        this.setting = setting;
        this.fix = fix;
    }

    public String setting() {
        return setting;
    }

    public String fix() {
        return fix;
    }
}
