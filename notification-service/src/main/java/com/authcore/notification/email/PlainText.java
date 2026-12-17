package com.authcore.notification.email;

import java.util.Set;
import java.util.regex.Pattern;

import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.Node;
import org.jsoup.nodes.TextNode;
import org.jsoup.select.NodeVisitor;

/**
 * The plain-text part of an email, written from its rendered HTML, so that a company's own
 * template (TEMPLATES.md) needs no text version of its own. Spam filters score HTML-only
 * emails worse, and some mail apps show only the text.
 *
 * <ul>
 * <li>Each paragraph, heading or block on its own, a blank line between them; a table's
 * rows on lines of their own, their cells side by side.</li>
 * <li>A link as its text with its address after it, in angle brackets: "Undo this change
 * &lt;https://...&gt;". Brackets, not parentheses: nothing mistakes "&gt;" for part of the
 * address, where a ")" after a token could be (RFC 3986, appendix C). Only the address
 * when the text is the address.</li>
 * <li>Left out: the head and its styles, scripts, images, comments, and whatever is
 * hidden with display: none (such as the preview text mail apps show next to the
 * subject).</li>
 * </ul>
 */
final class PlainText {
    private static final Set<String> PARAGRAPHS = Set.of("p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "table",
            "ul", "ol", "blockquote", "pre", "hr", "section", "article", "header", "footer");
    private static final Set<String> LINES = Set.of("tr", "li", "dt", "dd");
    private static final Set<String> CELLS = Set.of("td", "th");
    private static final Pattern HIDDEN = Pattern.compile("(?i)display\\s*:\\s*none");
    private static final Pattern SPACES = Pattern.compile("[\\s\\u00a0]+");
    // Markers while writing; turned into line breaks at the end. Not in any email's text.
    private static final char LINE = '\u0001';
    private static final char PARAGRAPH = '\u0002';

    private PlainText() {
    }

    static String of(String html) {
        Document document = Jsoup.parse(html);
        document.select("head, style, script, title, img, noscript").remove();
        for (Element element : document.select("[style]"))
            if (HIDDEN.matcher(element.attr("style")).find())
                element.remove();

        Writer writer = new Writer();
        document.body().traverse(writer);
        return writer.text();
    }

    private static final class Writer implements NodeVisitor {
        private final StringBuilder out = new StringBuilder();

        @Override
        public void head(Node node, int depth) {
            if (node instanceof TextNode text) {
                String words = SPACES.matcher(text.getWholeText()).replaceAll(" ");
                if (!words.isBlank())
                    out.append(words);
                else if (!out.isEmpty() && out.charAt(out.length() - 1) != ' ')
                    out.append(' ');
            } else if (node instanceof Element element) {
                String tag = element.normalName();
                if (tag.equals("br"))
                    out.append(LINE);
                else if (PARAGRAPHS.contains(tag))
                    out.append(PARAGRAPH);
                else if (LINES.contains(tag))
                    out.append(LINE);
                else if (CELLS.contains(tag))
                    out.append(' ');
                if (tag.equals("li"))
                    out.append("- ");
            }
        }

        @Override
        public void tail(Node node, int depth) {
            if (!(node instanceof Element element))
                return;
            String tag = element.normalName();
            if (tag.equals("a"))
                link(element);
            else if (PARAGRAPHS.contains(tag))
                out.append(PARAGRAPH);
            else if (LINES.contains(tag))
                out.append(LINE);
            else if (CELLS.contains(tag))
                out.append(' ');
        }

        private void link(Element link) {
            String address = link.attr("href").strip();
            if (!(address.startsWith("http://") || address.startsWith("https://") || address.startsWith("mailto:")))
                return;
            String text = SPACES.matcher(link.text()).replaceAll(" ").strip();
            // Around an image only (the logo): nothing to read, so nothing to write.
            if (text.isEmpty() || text.equals(address) || text.equals(address.replaceFirst("^mailto:", "")))
                return;
            out.append(" <").append(address).append('>');
        }

        String text() {
            StringBuilder result = new StringBuilder();
            int breaks = 0; // 0: in a line; 1: a line ended; 2: a paragraph ended
            for (String piece : out.toString().split("(?=[\\u0001\\u0002])|(?<=[\\u0001\\u0002])")) {
                if (piece.isEmpty())
                    continue;
                char first = piece.charAt(0);
                if (first == LINE || first == PARAGRAPH) {
                    breaks = Math.max(breaks, first == LINE ? 1 : 2);
                    continue;
                }
                String line = SPACES.matcher(piece).replaceAll(" ").strip();
                if (line.isEmpty())
                    continue;
                if (!result.isEmpty())
                    result.append(breaks >= 2 ? "\n\n" : breaks == 1 ? "\n" : " ");
                result.append(line);
                breaks = 0;
            }
            return result.append('\n').toString();
        }
    }
}
