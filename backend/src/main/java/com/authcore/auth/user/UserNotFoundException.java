package com.authcore.auth.user;

import java.util.UUID;

public class UserNotFoundException extends RuntimeException {
    public UserNotFoundException(Integer id) {
        super("User " + id + " not found");
    }

    /** By the id other apps see (the admin API's {id}). */
    public UserNotFoundException(UUID publicId) {
        super("User " + publicId + " not found");
    }
}
