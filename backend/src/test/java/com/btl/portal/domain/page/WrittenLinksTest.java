package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageDraftChecks.Findings;
import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import com.btl.portal.domain.page.WrittenLinks.Found;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE SERVER AND THE PAGE READ THE LINKS OF ONE TEXT THE SAME ({@link WrittenLinks}).
 *
 * <p>What the page finds is in {@code frontend/src/test/writtenLinks.json}, written there by
 * {@code writtenLinks.test.ts}, which runs the page's own reading over the texts the reviews of PR 978 tried and over
 * random ones. Asked of each here: a text the server has nothing against carries exactly the links the page draws, and
 * where it refuses one the page would draw, it is one of the named kinds of a host.
 */
class WrittenLinksTest {

	private static final Path WHAT_THE_PAGE_DRAWS = Path.of("..", "frontend", "src", "test", "writtenLinks.json");

	/** The hosts the page leaves to a browser to judge and the server, which has none, refuses. */
	private static final Map<String, Pattern> ONLY_THE_PAGE_DRAWS = Map.of(
			"a host of one name", Pattern.compile("[^.]*"),
			"a host that is a number", Pattern.compile(".*\\.[0-9][^.]*"),
			"a host with nothing between two full stops, or behind the last", Pattern.compile(".*\\.(?:\\..*)?"),
			"a name in the stand-in of another alphabet", Pattern.compile("(?i)(?:.*\\.)?xn--.*"),
			"a host with a sign in it", Pattern.compile(".*[^A-Za-z0-9._:-].*"));

	private static List<Found> in(String text) {
		List<Found> found = new ArrayList<>();
		WrittenLinks.in(text, found::add);
		return found;
	}

	private static List<String> drawn(List<Found> links) {
		return links.stream().filter(Found::drawn).map(Found::address).toList();
	}

	private static String kindOf(String address) {
		String host = address.replaceFirst("^https?://", "").replaceFirst("(?s)[/?#].*", "");

		return ONLY_THE_PAGE_DRAWS.entrySet().stream()
				.filter(kind -> !host.equals(address) && kind.getValue().matcher(host).matches())
				.map(Map.Entry::getKey).findFirst().orElse(null);
	}

	@Test
	void aTextTheServerHasNothingAgainstCarriesTheLinksThePageDrawsAndNoOther() throws IOException {
		JsonNode texts = new ObjectMapper().readTree(Files.readString(WHAT_THE_PAGE_DRAWS, StandardCharsets.UTF_8));
		Set<String> kinds = new HashSet<>();
		int clean = 0;
		int refused = 0;

		for (JsonNode one : texts) {
			String text = one.get(0).asString();
			List<String> page = new ArrayList<>();
			one.get(1).forEach(address -> page.add(address.asString()));
			List<Found> server = in(text);

			if (server.stream().allMatch(Found::drawn)) {
				assertThat(drawn(server)).as("%s", one).isEqualTo(page);
				clean += page.isEmpty() ? 0 : 1;
				continue;
			}

			refused++;

			for (Found link : server) {
				if (!link.drawn() && page.contains(link.address())) {
					assertThat(kindOf(link.address())).as("%s is drawn by the page and refused here: %s", link.address(), one).isNotNull();
					kinds.add(kindOf(link.address()));
				}
			}
		}

		/* The floors: the list is there, both answers are in it, and every kind the server is stricter about is met. */
		assertThat(texts.size()).isGreaterThan(1000);
		assertThat(clean).isGreaterThan(100);
		assertThat(refused).isGreaterThan(100);
		assertThat(kinds).isEqualTo(ONLY_THE_PAGE_DRAWS.keySet());
	}

	/** What the page draws as the brackets it is, the server names, so that it is refused and not published as brackets. */
	@Test
	void whatIsWrittenLikeALinkAndIsNoneIsFoundOnce() {
		assertThat(in("[a [b](javascript:x) [](/pravilnik) [c](/x y) [d]() [e] (f) [g](h"))
				.containsExactly(new Found("javascript:x", false), new Found("/pravilnik", false), new Found("/x y", false),
						new Found("", false));
	}

	/**
	 * The largest draft that may be saved, of the marks that made the check walk every line again for every bracket: 17
	 * seconds as it was reviewed. A second is a hundred times what it takes and far under what it took.
	 *
	 * <p>Each once as it is and once with a round bracket behind the last, which every bracket before it then has for its
	 * own: that is the text whose findings were 666 million characters.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"[", "[\\", "[](", "[a](", "[a", "[a](x", "[a](https://", "[a](mailto:a@", "](", "`[", "``", "\\", "|", "| [a](",
			"[a]()", " ", "[ ", "\n[", "<a", "<a\n", "član ", "poslednja izmena", "### Član 1. a\n", "1. [", "* [a](/", "[a](//", "[a](/x", "[a](mailto:", "[a](mailto:a@b.cc", "[a](https://a.rs/",
			"[a](https://a.rs/\u200b", "[a](x\u2028", "član 999 ", "### Član 9. a\nčlan 8\n", "<b> ", "[[gallery]]\n"})
	void theLargestDraftIsCheckedInUnderASecond(String mark) {
		for (String end : List.of("", ")", "\u200b)")) {
			isCheckedInUnderASecond(mark.repeat((20_000 - end.length()) / mark.length()) + end);
		}
	}

	private static void isCheckedInUnderASecond(String body) {
		PageText text = new PageText(new Pair("Uslovi", "Terms"), IntStream.range(0, 10)
				.mapToObj(at -> new Section("s" + at, null, new Words("Naslov", body), new Words("Heading", "Text"), true,
						PageText.BY_A_PERSON)).toList());

		org.junit.jupiter.api.Assertions.assertTimeoutPreemptively(Duration.ofSeconds(1), () -> {
			Findings refused = PageDraftChecks.refusals(PageDraftChecks.THE_RULEBOOK, text, text);
			Findings warned = PageDraftChecks.warnings(PageDraftChecks.THE_RULEBOOK, text, text, java.time.LocalDate.of(2027, 5, 4));

			assertThat(refused.first().size() + warned.first().size()).isLessThan(200);
			text.changesFrom(text);
		});
	}
}
