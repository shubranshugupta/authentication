package com.authcore.auth.common;

import java.util.function.Supplier;

import org.springframework.dao.PessimisticLockingFailureException;

/**
 * Runs a database change again when the database picked it as the victim of a deadlock,
 * which is what MySQL and PostgreSQL expect their clients to do. It happens when the same
 * row is inserted several times at once just after an older copy of it was deleted.
 *
 * <p>Spring reports a deadlock as a {@link PessimisticLockingFailureException}: as its
 * subclass CannotAcquireLockException from MySQL, and possibly as another one from
 * PostgreSQL, so the parent is caught.
 *
 * <p>The action must be safe to repeat, and not be part of a larger transaction (the
 * deadlock rolled that back).
 */
public final class DeadlockRetry {
    static final int MAX_ATTEMPTS = 3;

    private DeadlockRetry() {
    }

    public static <T> T run(Supplier<T> action) {
        for (int attempt = 1;; attempt++) {
            try {
                return action.get();
            } catch (PessimisticLockingFailureException e) {
                if (attempt == MAX_ATTEMPTS)
                    throw e;
            }
        }
    }
}
