package com.btl.portal.domain.visits;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.regex.MatchResult;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE KINDS OF PAGES ARE THE PAGES THE ROUTER HAS, both ways, and the one it answers everything else with. A page
 * added there and not here would be opened and refused by the route that counts, silently; it is red here instead.
 */
class VisitedPagesAreTheRoutesTest {

	private static final Path ROUTER = Path.of("..", "frontend", "src", "app", "routes.ts");

	/** The page of an address that leads nowhere, which is on no list of routes (`useRouteChrome.ts`). */
	private static final String NOWHERE = "notFound";

	@Test
	void everyPageOfTheRouterHasAKindAndNoKindIsWithoutOne() throws IOException {
		String router = Files.readString(ROUTER, StandardCharsets.UTF_8);
		List<String> named = Pattern.compile("seoKey: '(\\w+)'").matcher(router).results().map(MatchResult::group)
				.map(found -> found.replaceAll("^seoKey: '|'$", "")).distinct().toList();

		assertThat(named).as("no page was read out of the router").hasSizeGreaterThan(20);
		assertThat(Arrays.stream(VisitedPage.values()).map(VisitedPage::code))
				.containsExactlyInAnyOrderElementsOf(Stream.concat(named.stream(), Stream.of(NOWHERE)).toList());
	}

	/** A page named in any other way than the case above reads (a variable, a double quote) would be missed by it. */
	@Test
	void everyPageIsNamedInTheOneShapeTheCaseAboveReads() throws IOException {
		String router = Files.readString(ROUTER, StandardCharsets.UTF_8);

		assertThat(router.lines().map(String::strip)
				.filter(line -> line.matches(".*\\bseoKey:.*") && !line.matches(".*\\bseoKey: '\\w+'.*")).toList())
				.containsExactly("seoKey: string");
	}
}
