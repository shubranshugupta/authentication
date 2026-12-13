package com.authcore.notification.messaging;

/**
 * The message can never be sent, so trying again won't help: a broken or unknown message,
 * data that doesn't decrypt, an unknown template, or an address the mail server refuses for
 * good. It goes to the dead-letter queue at once, with the reason.
 *
 * <p>The reason is logged and stored on the dead letter: it never contains the address or
 * the template's values.
 */
public class PermanentFailure extends RuntimeException {
    public PermanentFailure(String reason) {
        super(reason);
    }

    public PermanentFailure(String reason, Throwable cause) {
        super(reason, cause);
    }
}
