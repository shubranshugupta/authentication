package com.authcore.auth.security;

import java.util.UUID;

import com.authcore.auth.user.Role;
import com.authcore.auth.user.User;

/**
 * The user an access token is issued to, as other apps read it from the token. A copy made
 * when the token is: a change of email, name or role shows in the next one, at the latest
 * auth.lifetimes.access-token (15 minutes) later.
 *
 * @param id            the public id: the token's "sub"
 * @param emailVerified whether the user confirmed the email
 * @param name          the first and the last name
 */
public record TokenUser(UUID id, String email, boolean emailVerified, String name, Role role) {

    public static TokenUser of(User user) {
        String last = user.getLastName() == null ? "" : user.getLastName().strip();
        String name = last.isEmpty() ? user.getFirstName().strip() : user.getFirstName().strip() + " " + last;
        return new TokenUser(user.getPublicId(), user.getEmail(), user.isEnabled(), name, user.getRole());
    }

    /** Leaves the email and the name out: logs must not contain them. */
    @Override
    public String toString() {
        return "TokenUser[id=" + id + ", role=" + role + "]";
    }
}
