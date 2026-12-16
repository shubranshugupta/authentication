package com.authcore.notification.email;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;
import org.thymeleaf.templateresolver.FileTemplateResolver;

import com.authcore.notification.common.NotificationProperties;

/**
 * A company's logo (EMAIL_LOGO_PATH) and templates (TEMPLATES_PATH), checked at startup;
 * EmailDeliveryTests sends a branded email the whole way.
 */
class BrandingTests {
    @TempDir
    Path folder;

    // ---- the logo ------------------------------------------------------------------------

    @Test
    void withoutALogoItsAuthCores() throws IOException {
        EmailLogo logo = new EmailLogo(properties("Acme", null, null));

        assertThat(logo.contentType()).isEqualTo("image/png");
        assertThat(logo.image().getContentAsByteArray()).isNotEmpty();
    }

    @Test
    void aPngOrJpegLogoIsEmbedded() throws IOException {
        Path png = write("logo.png", image("png"));
        Path jpeg = write("logo.jpg", image("jpg"));

        EmailLogo fromPng = new EmailLogo(properties("Acme", png.toString(), null));
        EmailLogo fromJpeg = new EmailLogo(properties("Acme", " " + jpeg + " ", null));

        assertThat(fromPng.contentType()).isEqualTo("image/png");
        assertThat(fromPng.image().getContentAsByteArray()).isEqualTo(Files.readAllBytes(png));
        assertThat(fromJpeg.contentType()).isEqualTo("image/jpeg");
    }

    @Test
    void aLogoThatCantBeUsedStopsTheStartup() throws IOException {
        Path svg = write("logo.png", "<svg xmlns=\"http://www.w3.org/2000/svg\"/>".getBytes(StandardCharsets.UTF_8));
        byte[] huge = new byte[EmailLogo.MAX_BYTES + 1];
        System.arraycopy(image("png"), 0, huge, 0, 8);
        Path tooBig = write("big.png", huge);

        assertThatThrownBy(() -> new EmailLogo(properties("Acme", folder.resolve("none.png").toString(), null)))
                .isInstanceOf(InvalidBrandingException.class).hasMessageContaining("EMAIL_LOGO_PATH: there is no file");
        assertThatThrownBy(() -> new EmailLogo(properties("Acme", svg.toString(), null)))
                .hasMessageContaining("isn't a PNG or JPEG");
        assertThatThrownBy(() -> new EmailLogo(properties("Acme", tooBig.toString(), null)))
                .hasMessageContaining("larger than 1 MB");
    }

    // ---- the templates -------------------------------------------------------------------

    @Test
    void aCompanysTemplateReplacesTheBuiltInOneAndTheOthersStay() throws IOException {
        write("password_reset_email.html", "<p>Your [[${appName}]] code: [[${token}]] <img src=\"cid:logo\"></p>");
        EmailRenderer renderer = new EmailRenderer(engine(folder), properties("Acme", null, folder.toString()));

        String replaced = renderer.render("password_reset_email", values());
        String builtIn = renderer.render("verify_registration_email", values());

        assertThat(replaced).isEqualTo("<p>Your Acme code: 12345678 <img src=\"cid:logo\"></p>");
        assertThat(builtIn).contains("Thank you for registering with Acme");
    }

    @Test
    void goodTemplatesPassTheCheckAndOtherFilesAreIgnored() throws IOException {
        write("password_reset_email.html", "<p th:text=\"${firstName}\">Name</p>");
        write("README.txt", "notes");
        write("logo.png", image("png"));

        TemplateCheck.check(folder, engine(folder));
    }

    /** It would never be used, so it's surely a mistake. */
    @Test
    void aTemplateWithAnotherNameStopsTheStartup() throws IOException {
        write("password_rest_email.html", "<p>typo</p>");

        assertThatThrownBy(() -> TemplateCheck.check(folder, engine(folder)))
                .isInstanceOf(InvalidBrandingException.class)
                .hasMessageContaining("password_rest_email.html isn't the name of a template")
                .extracting(e -> ((InvalidBrandingException) e).fix()).asString()
                .contains("password_reset_email.html", "verify_registration_email.html");
    }

    @Test
    void aTemplateThatDoesntRenderStopsTheStartup() throws IOException {
        write("delete_account_email.html", "<p th:text=\"${firstName.noSuchMethod()}\">x</p>");

        assertThatThrownBy(() -> TemplateCheck.check(folder, engine(folder)))
                .isInstanceOf(InvalidBrandingException.class)
                .hasMessageContaining("delete_account_email.html can't be rendered");
    }

    @Test
    void aMissingFolderStopsTheStartup() {
        assertThatThrownBy(() -> TemplateCheck.check(folder.resolve("none"), engine(folder)))
                .hasMessageContaining("TEMPLATES_PATH: there is no folder");
    }

    @Test
    void valuesInACompanysTemplateAreEscapedToo() throws IOException {
        write("password_reset_email.html", "<p>[[${firstName}]]</p>");
        EmailRenderer renderer = new EmailRenderer(engine(folder), properties("Acme", null, folder.toString()));
        Map<String, Object> values = values();
        values.put("firstName", "<script>alert(1)</script>");

        assertThat(renderer.render("password_reset_email", values)).isEqualTo("<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
    }

    // ---- helpers -------------------------------------------------------------------------

    static NotificationProperties properties(String appName, String logoPath, String templatesPath) {
        return new NotificationProperties("key", new NotificationProperties.Mail("noreply@example.com", appName),
                List.of(Duration.ofSeconds(10)), Duration.ofDays(7),
                new NotificationProperties.Branding(appName, logoPath, templatesPath));
    }

    /** Like the application's: the company's folder first, then the built-in templates. */
    private static SpringTemplateEngine engine(Path companyTemplates) {
        FileTemplateResolver company = new FileTemplateResolver();
        company.setPrefix(companyTemplates.toAbsolutePath() + "/");
        company.setSuffix(".html");
        company.setTemplateMode(TemplateMode.HTML);
        company.setCharacterEncoding("UTF-8");
        company.setCheckExistence(true);
        company.setOrder(1);
        ClassLoaderTemplateResolver builtIn = new ClassLoaderTemplateResolver();
        builtIn.setPrefix("templates/");
        builtIn.setSuffix(".html");
        builtIn.setTemplateMode(TemplateMode.HTML);
        builtIn.setCharacterEncoding("UTF-8");
        builtIn.setOrder(2);
        SpringTemplateEngine engine = new SpringTemplateEngine();
        engine.addTemplateResolver(company);
        engine.addTemplateResolver(builtIn);
        return engine;
    }

    private static Map<String, Object> values() {
        Map<String, Object> values = new HashMap<>();
        values.put("firstName", "Jane");
        values.put("lastName", "Doe");
        values.put("token", "12345678");
        values.put("validFor", "15 minutes");
        values.put("frontendUrl", "https://app.example.com/");
        return values;
    }

    private Path write(String name, String content) throws IOException {
        return write(name, content.getBytes(StandardCharsets.UTF_8));
    }

    private Path write(String name, byte[] content) throws IOException {
        return Files.write(folder.resolve(name), content);
    }

    static byte[] image(String format) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB), format, out);
        return out.toByteArray();
    }
}
