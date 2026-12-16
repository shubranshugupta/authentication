package com.authcore.notification.email;

import org.springframework.boot.diagnostics.AbstractFailureAnalyzer;
import org.springframework.boot.diagnostics.FailureAnalysis;

/** A short "APPLICATION FAILED TO START" message for a logo or template that can't be used. */
public class BrandingFailureAnalyzer extends AbstractFailureAnalyzer<InvalidBrandingException> {
    @Override
    protected FailureAnalysis analyze(Throwable rootFailure, InvalidBrandingException cause) {
        return new FailureAnalysis(cause.getMessage(), cause.fix() + " (see TEMPLATES.md)", cause);
    }
}
