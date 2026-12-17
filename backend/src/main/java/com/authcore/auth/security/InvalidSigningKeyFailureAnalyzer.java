package com.authcore.auth.security;

import org.springframework.boot.diagnostics.AbstractFailureAnalyzer;
import org.springframework.boot.diagnostics.FailureAnalysis;

/** Prints an unusable signing key as a short "APPLICATION FAILED TO START" message. */
public class InvalidSigningKeyFailureAnalyzer extends AbstractFailureAnalyzer<InvalidSigningKeyException> {

    @Override
    protected FailureAnalysis analyze(Throwable rootFailure, InvalidSigningKeyException cause) {
        return new FailureAnalysis(
                "The signing key " + cause.getFile() + " can't be used: " + cause.getProblem() + ".",
                "Name PEM files with RSA private keys in JWT_SIGNING_KEYS, separated by commas. Make one with: "
                        + "openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out signing-key.pem "
                        + "(see README.md).",
                cause);
    }
}
