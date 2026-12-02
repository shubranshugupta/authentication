package com.authcore.auth.user.account;

import com.authcore.auth.user.Role;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * The logged-in user's profile ({@code GET /api/v1/users/me}). {@code role} tells a web app
 * whether to show the admin pages; {@code hasPassword} is false for an account made by
 * signing in with Google until "forgot password" sets one, which changing the email,
 * two-factor authentication and deleting the account need.
 */
@Data
@Builder
@AllArgsConstructor
@NoArgsConstructor
public class UserResponse {
    private String email;
    private String firstName;
    private String lastName;
    private Role role;
    private boolean hasPassword;
}
