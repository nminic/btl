package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * The pages as the portal has them, for the cases that need no database: the Serbian of {@code pages.json} and the English
 * of {@code pagesInEnglish.json}, which {@code PageApiTest} and {@code PagesInEnglishFixtureTest} hold to the migrations.
 * The English file has no headings, so each is here the number of the Serbian one and a word.
 */
final class TheWrittenPages {

	private static final Path SERBIAN = Path.of("..", "frontend", "src", "test", "mock", "pages.json");

	private static final Path ENGLISH = Path.of("..", "frontend", "src", "components", "markdownEditor", "pagesInEnglish.json");

	private TheWrittenPages() {
	}

	private static Map<String, JsonNode> read(Path from) {
		try {
			Map<String, JsonNode> pages = new TreeMap<>();
			new ObjectMapper().readTree(Files.readString(from, StandardCharsets.UTF_8))
					.forEach(page -> pages.put(page.path("slug").asString(), page.path("sections")));
			return pages;
		}
		catch (IOException gone) {
			throw new UncheckedIOException(gone);
		}
	}

	static Map<String, PageText> all() {
		Map<String, JsonNode> english = read(ENGLISH);
		Map<String, PageText> pages = new TreeMap<>();

		read(SERBIAN).forEach((slug, sections) -> {
			List<Section> all = new ArrayList<>();

			for (int at = 0; at < sections.size(); at++) {
				String heading = sections.get(at).path("heading").asString();
				String body = sections.get(at).path("body").asString();
				all.add(new Section("s" + (at + 1), !body.contains(PageDraftChecks.MARKER) ? null : heading.contains("Dukati") ? "ducats" : "prices",
						new Words(heading, body), new Words(heading.replaceFirst("(?<=\\. ).*", "Section named " + (at + 1)),
								english.get(slug).get(at).path("body").asString()), true, PageText.BY_A_PERSON));
			}

			pages.put(slug, new PageText(new Pair(slug, slug + " in English"), all));
		});

		return pages;
	}

	static PageText rulebook() {
		return all().get(PageDraftChecks.THE_RULEBOOK);
	}
}
