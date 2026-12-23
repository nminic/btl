package com.btl.portal.domain.page;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * THE LINKS OF A WRITTEN TEXT, READ HERE THE WAY THE PAGE READS THEM, so that what is refused before publishing is what a
 * reader would find broken, and what is let through is what he is given.
 *
 * <p>The page reads a text in {@code frontend/src/components/markdownText.ts}: into pieces first (a paragraph is all of
 * its lines together, so a link may be broken over two of them), then along each piece, where an escaped character and a
 * value between backticks are taken whole before a link is looked for. This does the same and nothing else of it. A test
 * cannot run that file from here, so both layers read one list of texts, written and random, with the links the page
 * found in each ({@code WrittenLinksTest} and {@code writtenLinks.test.ts}).
 *
 * <p>Two things are asked that the page does not ask, and both only refuse more: brackets that look like a link and are
 * not drawn as one are found too ({@link Found#drawn}), and the host of another site has to be a plain name
 * ({@link #isASite}).
 *
 * <p><b>One walk from the left to the right.</b> Where the next closing bracket, the next round one and the next blank
 * stand is remembered and only ever moves forward, so a text of twenty thousand open brackets costs what any other of
 * its length does.
 */
final class WrittenLinks {

	/**
	 * @param address what stands in the round brackets
	 * @param drawn   whether the page makes a link of it; where it does not, the reader sees the brackets
	 */
	record Found(String address, boolean drawn) {
	}

	/** What JavaScript calls a blank, in {@code \s} and in {@code trim}, which is more than Java does. */
	private static final String BLANKS = "\t\n\u000B\f\r \u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008"
			+ "\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF";

	private static final String LINE_ENDS = "\n\r\u2028\u2029";

	/** A heading or an item of a list; a rule and the place of a drawing are asked about whole. */
	private static final Pattern A_LINE_OF_ITS_OWN = Pattern.compile("(?:#{2,6}|[-*])[" + BLANKS + "]");

	private static final Pattern A_NUMBERED_LINE = Pattern.compile("(0|[1-9][0-9]{0,8})\\.[" + BLANKS + "]");

	private static final Pattern A_RULE = Pattern.compile("-{3,}");

	/** The characters a backslash makes literal ({@code ESCAPABLE}). */
	private static final String ESCAPABLE = "*_`[]#-.|";

	private static final Pattern A_SITE = Pattern.compile("https?://([^/?#:]*)(?::0*([0-9]{0,5}))?(?=[/?#]|\\z)");

	private static final Pattern A_LABEL = Pattern.compile("(?!(?i:xn--))[A-Za-z0-9_-]+");

	private static final Pattern THE_LAST_LABEL = Pattern.compile("(?!(?i:xn--))[A-Za-z_-][A-Za-z0-9_-]*");

	private static final Pattern A_LABEL_OF_A_MAILBOX = Pattern.compile("(?!-)[A-Za-z0-9-]+(?<!-)");

	private static final Pattern A_NAME_OF_A_MAILBOX = Pattern.compile("[A-Za-z0-9_+-]+");

	private static final Pattern THE_LAST_OF_A_MAILBOX = Pattern.compile("[A-Za-z]{2,}");

	private final String text;

	private int closing = -1;

	private int round = -1;

	private int blank = -1;

	private int invisible = -1;

	/** The closing bracket whose address was already found to be none, so the brackets inside its words do not ask again. */
	private int refused = -1;

	private WrittenLinks(String text) {
		this.text = text;
	}

	/**
	 * Every link of a text, and everything written like one, in the order it is read. Handed over one by one and not kept:
	 * where many brackets have one closing one between them, each carries the rest of the text for its address, and all of
	 * them together are the square of what was written.
	 */
	static void in(String text, Consumer<Found> found) {
		piecesOf(text).forEach(piece -> new WrittenLinks(piece).read(found));
	}

	/**
	 * The runs of a text that are read as one line each: a paragraph with its lines joined, a heading, an item of a list,
	 * a cell of a table. {@code blocksOf} of the page, without what a block is drawn as.
	 */
	static List<String> piecesOf(String text) {
		List<String> pieces = new ArrayList<>();
		List<String> paragraph = new ArrayList<>();

		for (String raw : text.split("\n", -1)) {
			String line = trimmed(raw);

			if (!line.isEmpty() && !isOfItsOwn(line, !paragraph.isEmpty())) {
				paragraph.add(line);
				continue;
			}

			close(pieces, paragraph);

			if (isARow(line)) {
				pieces.addAll(List.of(line.split("\\|")));
			}
			else {
				pieces.add(line);
			}
		}

		close(pieces, paragraph);

		return pieces;
	}

	private static String trimmed(String raw) {
		int from = 0;
		int to = raw.length();

		while (from < to && isBlank(raw.charAt(from))) {
			from++;
		}

		while (to > from && isBlank(raw.charAt(to - 1))) {
			to--;
		}

		return raw.substring(from, to);
	}

	private static boolean isBlank(char one) {
		return BLANKS.indexOf(one) >= 0;
	}

	private static void close(List<String> pieces, List<String> paragraph) {
		pieces.add(String.join("\n", paragraph));
		paragraph.clear();
	}

	private static boolean isOfItsOwn(String line, boolean afterWords) {
		Matcher number = A_NUMBERED_LINE.matcher(line);

		return A_LINE_OF_ITS_OWN.matcher(line).lookingAt() || A_RULE.matcher(line).matches()
				|| line.equals(PageDraftChecks.MARKER) || isARow(line)
				|| (number.lookingAt() && (!afterWords || number.group(1).equals("1")));
	}

	private static boolean isARow(String line) {
		return line.length() > 1 && line.startsWith("|") && line.endsWith("|")
				&& line.chars().noneMatch(one -> LINE_ENDS.indexOf(one) >= 0);
	}

	private void read(Consumer<Found> found) {
		int at = 0;

		while (at < text.length()) {
			char one = text.charAt(at);

			if (one == '\\' && at + 1 < text.length() && ESCAPABLE.indexOf(text.charAt(at + 1)) >= 0) {
				at += 2;
			}
			else if (one == '`') {
				int end = text.indexOf('`', at + 1);
				at = end > at + 1 ? end + 1 : at + 1;
			}
			else {
				at = one == '[' ? behindTheBracket(at, found) : at + 1;
			}
		}
	}

	/** Where to read on from an open bracket: behind the link it opens, or behind the bracket itself. */
	private int behindTheBracket(int at, Consumer<Found> found) {
		int close = closingFrom(at + 1);

		if (close == refused || !text.startsWith("](", close)) {
			return at + 1;
		}

		while (round < close || (round < text.length() && text.charAt(round) != ')')) {
			round++;
		}

		while (blank < close || (blank < text.length() && !isBlank(text.charAt(blank)))) {
			blank++;
		}

		if (round == text.length()) {
			return at + 1;
		}

		String address = text.substring(close + 2, round);
		boolean drawn = close > at + 1 && blank > round && isDrawn(address, close + 2);

		found.accept(new Found(address, drawn));

		if (drawn) {
			return round + 1;
		}

		refused = close;

		return at + 1;
	}

	/** The first closing bracket from here on that no backslash makes a letter; a backslash at the end of a line ends the
	 *  words of a link, as it does on the page. */
	private int closingFrom(int from) {
		if (closing < from) {
			closing = from;

			while (closing < text.length() && text.charAt(closing) != ']') {
				if (text.charAt(closing) == '\\') {
					if (closing + 1 == text.length() || LINE_ENDS.indexOf(text.charAt(closing + 1)) >= 0) {
						break;
					}

					closing++;
				}

				closing++;
			}
		}

		return closing;
	}

	/** The closed list of {@code addressOf}: an address of the portal, a mailbox, or a site named with its scheme. */
	private boolean isDrawn(String address, int from) {
		if (address.startsWith("/")) {
			return !address.startsWith("//") && !address.startsWith("/\\");
		}

		return address.startsWith("mailto:") ? isAMailbox(address.substring("mailto:".length()))
				: isASite(address) && !isInvisibleFrom(from);
	}

	/** Whether a character nobody sees stands between here and the round bracket. */
	private boolean isInvisibleFrom(int from) {
		while (invisible < from || (invisible < text.length() && !isInvisible(text.codePointAt(invisible)))) {
			invisible++;
		}

		return invisible < round;
	}

	private static boolean isInvisible(int one) {
		return Character.isISOControl(one) || Character.getType(one) == Character.FORMAT;
	}

	/** {@code mailOf} of the page, part by part. */
	private static boolean isAMailbox(String typed) {
		int at = typed.indexOf('@');

		return at > 0 && !typed.regionMatches(true, 0, "www.", 0, 4)
				&& are(typed.substring(0, at), A_NAME_OF_A_MAILBOX, A_NAME_OF_A_MAILBOX)
				&& typed.indexOf('.', at) > 0
				&& are(typed.substring(at + 1), A_LABEL_OF_A_MAILBOX, THE_LAST_OF_A_MAILBOX);
	}

	/**
	 * An address of another site whose host, as it was typed, is the host that opens. Vlasnik, 03.10.2026 (PDL P15):
	 * „Adresa sa „@” ili sa slovima van latinice u hostu ne postaje veza nego ostaje običan tekst.”
	 *
	 * <p>The page asks a browser whether the rest of it is an address ({@code outsideLink.ts}). There is no browser here,
	 * so the host has to be what the host of a site is: names with full stops between them, the last one not beginning
	 * with a digit. A site named by a number, a host of one name and one written in the alphabet's stand-in ({@code xn--}) are
	 * drawn by the page and refused here; that is derived and not the owner's word.
	 */
	private static boolean isASite(String address) {
		Matcher site = A_SITE.matcher(address);

		return site.lookingAt() && site.group(1).contains(".") && are(site.group(1), A_LABEL, THE_LAST_LABEL)
				&& isAPort(site.group(2));
	}

	private static boolean isAPort(String typed) {
		return typed == null || typed.isEmpty() || Integer.parseInt(typed) <= 65_535;
	}

	/** Whether what stands between the full stops is each a label, and the last of them this one. */
	private static boolean are(String typed, Pattern label, Pattern last) {
		int from = 0;

		for (int dot = typed.indexOf('.'); dot >= 0; dot = typed.indexOf('.', from)) {
			if (!label.matcher(typed.substring(from, dot)).matches()) {
				return false;
			}

			from = dot + 1;
		}

		return last.matcher(typed.substring(from)).matches();
	}
}
