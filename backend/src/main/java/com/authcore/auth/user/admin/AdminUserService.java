package com.authcore.auth.user.admin;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import com.authcore.auth.audit.AuditEvent;
import com.authcore.auth.audit.AuditLog;
import com.authcore.auth.common.AuthConfigProperties;
import com.authcore.auth.common.RetryingTransaction;
import com.authcore.auth.mfa.TwoFactorService;
import com.authcore.auth.notification.SecurityAlert;
import com.authcore.auth.notification.SecurityNotifier;
import com.authcore.auth.security.PasswordConfirmation;
import com.authcore.auth.security.Reauthentication;
import com.authcore.auth.session.ClientInfo;
import com.authcore.auth.session.SessionService;
import com.authcore.auth.user.Role;
import com.authcore.auth.user.User;
import com.authcore.auth.user.UserNotFoundException;
import com.authcore.auth.user.UserRepository;

import lombok.RequiredArgsConstructor;

/**
 * What admins can do with other users. Admins can't lock or demote themselves, so nobody
 * locks themselves out by mistake. Every change needs the admin's password.
 */
@Service
@RequiredArgsConstructor
public class AdminUserService {
    public static final int DEFAULT_PAGE_SIZE = 20;
    public static final int MAX_PAGE_SIZE = 100;

    private final UserRepository userRepository;
    private final SessionService sessions;
    private final RetryingTransaction transaction;
    private final AuthConfigProperties properties;
    private final Reauthentication reauthentication;
    private final AuditLog audit;
    private final TwoFactorService twoFactor;
    private final SecurityNotifier notifier;

    /** Users ordered by id. Out-of-range page numbers and sizes are clamped. */
    public AdminUserPageResponse listUsers(int page, int size) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.clamp(size, 1, MAX_PAGE_SIZE);
        Page<User> users = userRepository.findAll(PageRequest.of(safePage, safeSize, Sort.by("id")));
        Set<Integer> withTwoFactor = twoFactor.enabledAmong(users.map(User::getId).getContent());

        return new AdminUserPageResponse(
                users.map(user -> AdminUserResponse.from(user, withTwoFactor.contains(user.getId()))).getContent(),
                users.getNumber(),
                users.getSize(),
                users.getTotalElements(),
                users.getTotalPages());
    }

    public AdminUserResponse getUser(UUID id) {
        return userRepository.findByPublicId(id)
                .map(this::response)
                .orElseThrow(() -> new UserNotFoundException(id));
    }

    /** Logs the user out everywhere, and keeps them out until they are unlocked. */
    public AdminUserResponse lock(PasswordConfirmation admin, UUID id) {
        reauthentication.check(admin);
        User user = change(id, found -> {
            refuseSelf(admin, found);
            if (!found.isLocked())
                found.setLockedAt(Instant.now());
            sessions.endAll(found);
        });
        audit.record(AuditEvent.USER_LOCKED, user.getId(), "by", admin.userId());
        return response(user);
    }

    public AdminUserResponse unlock(PasswordConfirmation admin, UUID id) {
        reauthentication.check(admin);
        User user = change(id, found -> found.setLockedAt(null));
        audit.record(AuditEvent.USER_UNLOCKED, user.getId(), "by", admin.userId());
        return response(user);
    }

    public void endSessions(PasswordConfirmation admin, UUID id) {
        reauthentication.check(admin);
        User user = change(id, sessions::endAll);
        audit.record(AuditEvent.USER_LOGGED_OUT, user.getId(), "by", admin.userId());
    }

    /** Takes effect with the user's next request: roles are never read from tokens. */
    public AdminUserResponse changeRole(PasswordConfirmation admin, UUID id, Role role) {
        reauthentication.check(admin);
        User user = change(id, found -> {
            refuseSelf(admin, found);
            if (role != Role.ADMIN && properties.isAdminEmail(found.getEmail()))
                throw new AdminActionRefusedException(
                        "This email is listed in AUTH_ADMIN_EMAILS, so the next start would make the user an admin again. Remove it there first.");
            found.setRole(role);
        });
        audit.record(AuditEvent.ROLE_CHANGED, user.getId(), "role", role, "by", admin.userId());
        return response(user);
    }

    /**
     * For a user who lost both their phone and their recovery codes. They log in with the
     * password alone again, and can turn it on again with a new phone. Emails the user.
     */
    public AdminUserResponse disableTwoFactor(PasswordConfirmation admin, UUID id, ClientInfo client) {
        reauthentication.check(admin);
        User user = change(id, found -> {
            refuseSelf(admin, found);
            if (!twoFactor.remove(found.getId()))
                throw new AdminActionRefusedException("Two-factor authentication is off for this user already.");
        });
        audit.record(AuditEvent.TWO_FACTOR_DISABLED, user.getId(), "by", admin.userId());
        notifier.send(user.getId(), SecurityAlert.TWO_FACTOR_DISABLED_BY_ADMIN, client);
        return response(user);
    }

    /** Throwing in {@code change} rolls it back. */
    private User change(UUID id, Consumer<User> change) {
        return transaction.run(() -> {
            User user = userRepository.findAndLockByPublicId(id).orElseThrow(() -> new UserNotFoundException(id));
            change.accept(user);
            return userRepository.save(user);
        });
    }

    private AdminUserResponse response(User user) {
        return AdminUserResponse.from(user, twoFactor.isEnabled(user.getId()));
    }

    private static void refuseSelf(PasswordConfirmation admin, User user) {
        if (admin.userId().equals(user.getId()))
            throw new AdminActionRefusedException("Admins can't do this to themselves.");
    }
}
