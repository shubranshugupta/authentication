package com.authcore.auth.security;

import lombok.Getter;

/** A file in JWT_SIGNING_KEYS (or the development key file) isn't a key AuthCore can sign with. */
@Getter
public class InvalidSigningKeyException extends RuntimeException {
    private final String file;
    private final String problem;

    public InvalidSigningKeyException(String file, String problem) {
        super("The signing key " + file + " can't be used: " + problem);
        this.file = file;
        this.problem = problem;
    }
}
