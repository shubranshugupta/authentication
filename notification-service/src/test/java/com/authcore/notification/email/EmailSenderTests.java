package com.authcore.notification.email;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.ConnectException;

import org.eclipse.angus.mail.smtp.SMTPAddressFailedException;
import org.eclipse.angus.mail.smtp.SMTPSendFailedException;
import org.junit.jupiter.api.Test;
import org.springframework.mail.MailSendException;

import jakarta.mail.Address;
import jakarta.mail.MessagingException;
import jakarta.mail.SendFailedException;
import jakarta.mail.internet.InternetAddress;

/** Which SMTP failures are for good (5xx), and which may pass. */
class EmailSenderTests {
    private static MailSendException wrapped(Exception smtp) {
        return new MailSendException("Failed messages", null,
                java.util.Map.of(new Object(), new SendFailedException("Invalid Addresses", smtp)));
    }

    @Test
    void aRecipientRefusedWith5xxIsForGood() throws Exception {
        Address to = new InternetAddress("nobody@example.com");
        assertThat(EmailSender.refusedForGood(
                wrapped(new SMTPAddressFailedException((InternetAddress) to, "RCPT TO", 550, "550 no such user"))))
                .isTrue();
    }

    @Test
    void aMessageRefusedWith5xxIsForGood() {
        assertThat(EmailSender.refusedForGood(
                wrapped(new SMTPSendFailedException("DATA", 554, "554 rejected", null, null, null, null)))).isTrue();
    }

    @Test
    void a4xxOrNoConnectionMayPass() throws Exception {
        Address to = new InternetAddress("busy@example.com");
        assertThat(EmailSender.refusedForGood(
                wrapped(new SMTPAddressFailedException((InternetAddress) to, "RCPT TO", 450, "450 try later"))))
                .isFalse();
        assertThat(EmailSender.refusedForGood(new MailSendException("Mail server connection failed",
                new MessagingException("Couldn't connect", new ConnectException("Connection refused"))))).isFalse();
    }
}
