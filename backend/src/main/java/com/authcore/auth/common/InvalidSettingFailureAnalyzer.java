package com.authcore.auth.common;

import org.springframework.boot.diagnostics.AbstractFailureAnalyzer;
import org.springframework.boot.diagnostics.FailureAnalysis;

/** Prints a setting with an unknown value as a short "APPLICATION FAILED TO START" message. */
public class InvalidSettingFailureAnalyzer extends AbstractFailureAnalyzer<InvalidSettingException> {

    @Override
    protected FailureAnalysis analyze(Throwable rootFailure, InvalidSettingException cause) {
        return new FailureAnalysis(
                cause.getName() + " is \"" + cause.getValue() + "\", which isn't a value it can have.",
                "Set " + cause.getName() + " to " + cause.getExpected() + " (see README.md).",
                cause);
    }
}
