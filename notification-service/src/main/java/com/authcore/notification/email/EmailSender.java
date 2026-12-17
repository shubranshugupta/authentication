package com.authcore.notification.email;

import java.io.UnsupportedEncodingException;

import org.eclipse.angus.mail.smtp.SMTPAddressFailedException;
import org.eclipse.angus.mail.smtp.SMTPSendFailedException;
import org.springframework.mail.MailException;
import org.springframework.mail.MailParseException;
import org.springframework.mail.MailPreparationException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;

import com.authcore.notification.common.NotificationProperties;
import com.authcore.notification.messaging.PermanentFailure;

import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;

/**
 * Sends a rendered email over SMTP, with the logo inline (EmailLogo), and a plain-text part
 * written from the HTML (PlainText).
 *
 * <p>Sorts failures for the retries: a mail server that answers 5xx for the address or the
 * message refuses it for good ({@link PermanentFailure}); anything else (no connection, a
 * timeout, 4xx, a failed login) may pass, and is thrown on to be tried again later.
 */
@Component
public class EmailSender {
    private final JavaMailSender mail;
    private final NotificationProperties.Mail sender;
    private final EmailLogo logo;

    public EmailSender(JavaMailSender mail, NotificationProperties properties, EmailLogo logo) {
        this.mail = mail;
        this.sender = properties.mail();
        this.logo = logo;
    }

    public void send(String to, String subject, String html) {
        MimeMessage message;
        try {
            message = mail.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
            helper.setTo(to);
            helper.setFrom(sender.from(), sender.fromName());
            helper.setSubject(subject);
            helper.setText(PlainText.of(html), html);
            helper.addInline(EmailLogo.CONTENT_ID, logo.image(), logo.contentType());
        } catch (MessagingException | UnsupportedEncodingException | MailParseException e) {
            throw new PermanentFailure("the email can't be built", e);
        }
        try {
            mail.send(message);
        } catch (MailParseException | MailPreparationException e) {
            throw new PermanentFailure("the email can't be built", e);
        } catch (MailException e) {
            if (refusedForGood(e))
                throw new PermanentFailure("the mail server refused it for good", e);
            throw e;
        }
    }

    /** An SMTP reply 5xx to the address or the message. */
    static boolean refusedForGood(Throwable e) {
        Throwable cause = e;
        for (int depth = 0; cause != null && depth < 20; depth++, cause = next(cause)) {
            if (cause instanceof SMTPAddressFailedException address && address.getReturnCode() >= 500)
                return true;
            if (cause instanceof SMTPSendFailedException send && send.getReturnCode() >= 500)
                return true;
        }
        return false;
    }

    /** MessagingException keeps its causes in getNextException, and Spring's in getMessageExceptions. */
    private static Throwable next(Throwable e) {
        if (e instanceof org.springframework.mail.MailSendException send && send.getMessageExceptions().length > 0
                && send.getMessageExceptions()[0] != e)
            return send.getMessageExceptions()[0];
        if (e instanceof MessagingException messaging && messaging.getNextException() != null
                && messaging.getNextException() != e)
            return messaging.getNextException();
        return e.getCause() == e ? null : e.getCause();
    }
}
