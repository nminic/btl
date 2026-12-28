package com.btl.portal.web;

import com.btl.portal.domain.card.CompetitorCard;
import com.btl.portal.domain.card.WhatACardSays;
import com.btl.portal.domain.card.WhatAPageSays;
import com.btl.portal.domain.card.WhatAnEventSays;
import com.btl.portal.domain.mail.WhatTheMessageSays.Portal;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.town.ForeignTowns;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * THE TITLE, THE DESCRIPTION AND THE PICTURE OF EVERY PUBLIC PAGE, IN THE FIRST ANSWER OF THE SERVER.
 *
 * <p>Owner, 29.07.2026: „Svaka strana nosi svoj naslov i meta opis.” The browser has written them since, but a network
 * runs no script and a search engine reads the page before it does, and what they read was the front page at every address.
 * On 27.12.2026 he took the package that says so (steps „1 I 2”, {@code btl-produkt/predlozi/seo/plan.md}): nginx asks this
 * route while it sends the page and puts the answer into its head, as it has done for the profile since 15.11.2026
 * ({@link CompetitorPreviewApi}, which is not changed by this and answers for the profile alone).
 *
 * <p><b>There are three answers, and the two that are not a page are told apart.</b>
 * <ul>
 * <li>A page: its own block.
 * <li>An event, a team or a league THAT DOES NOT EXIST: the words the browser shows for it and {@code noindex}, so that no
 * search engine keeps an address with nothing at it. It is an answer of 200, because nginx turns every other one into the
 * block of the front page.
 * <li>An address that is none of these: a 404, and with it the block of the front page. A server that is down or fails ends
 * there too and NEVER in {@code noindex}: one outage would otherwise take good pages out of a search engine.
 * </ul>
 *
 * <p><b>Nobody is asked who he is.</b> There is no reader here, nginx sends no cookie, and a league that is not public yet
 * is answered as one that does not exist, to its administration as well. Who is going to an event and its comments are not
 * read ({@link EventCards}).
 *
 * <p><b>Every value goes out escaped for an attribute</b> ({@link CompetitorPreviewApi#property}): the name of an event
 * and of a team is typed by somebody.
 */
@RestController
class PagePreviewApi {

	/** Named by the language, with the address of the page beside it, and the string {@link ApiSecurity} opens. */
	static final String ASKED_AT = "/api/previews/page/{language}";

	/** The pages that are one and the same whoever and whatever is asked, and where their words are in {@code seo}. */
	static final Map<String, String> PAGES = Map.ofEntries(
			Map.entry("", "home"),
			Map.entry("kalendar", "calendar"),
			Map.entry("takmicari", "competitors"),
			Map.entry("tabela", "table"),
			Map.entry("top-liste", "topBoards"),
			Map.entry("lige", "leagues"),
			Map.entry("timovi", "teams"),
			Map.entry("pravilnik", "rulebook"),
			Map.entry("registracija", "register"),
			Map.entry("politika-privatnosti", "privacy"),
			Map.entry("uslovi-koriscenja", "terms"));

	private final EventCards events;
	private final JdbcClient db;
	private final Clock clock;
	private final Portal portal;

	PagePreviewApi(EventCards events, JdbcClient db, Clock clock, @Value("${btl.portal.address}") String portal) {
		this.events = events;
		this.db = db;
		this.clock = clock;
		this.portal = new Portal(portal);
	}

	@GetMapping(ASKED_AT)
	ResponseEntity<byte[]> preview(@PathVariable String language, @RequestParam(required = false) String address,
			HttpServletResponse response) throws IOException {
		/* A zero character is in no address of ours, and the database takes no text that holds one. */
		Optional<Page> page = WhatACardSays.of(language)
				.filter(spoken -> !NoTextHoldsAZero.holdsAZero(address))
				.flatMap(spoken -> pageAt(spoken, pathOf(spoken, String.valueOf(address))));

		if (page.isEmpty()) {
			return PhotoApi.nothingIsHere(response);
		}

		return ResponseEntity.ok()
				.contentType(new MediaType(MediaType.TEXT_HTML, StandardCharsets.UTF_8))
				.cacheControl(CacheControl.noStore())
				.body(block(page.get()).getBytes(StandardCharsets.UTF_8));
	}

	/** What stands under the language, as {@code canonicalPath} of the portal writes it: lower case and no slash after it. */
	private static List<String> pathOf(WhatACardSays language, String address) {
		String path = address.toLowerCase(Locale.ROOT).replaceAll("/+$", "");
		String under = "/" + language.code();

		if (path.equals(under)) {
			return List.of("");
		}

		return path.startsWith(under + "/") ? List.of(path.substring(under.length() + 1).split("/")) : List.of();
	}

	/**
	 * @param title the title as it stands in the tab, the name of the League after it where it belongs
	 * @param path  the address below the language that counts as this page's own
	 * @param card  the address of its card, or null where the logo stands for it
	 */
	private record Page(WhatACardSays language, String title, String description, String path, boolean found,
			String card, String cardAlt) {
	}

	private Optional<Page> pageAt(WhatACardSays language, List<String> path) {
		return switch (path.size()) {
			case 1 -> Optional.ofNullable(PAGES.get(path.getFirst())).map(key -> fixed(language, path.getFirst(), key));
			case 2 -> switch (path.getFirst()) {
				case "kalendar" -> Optional.of(event(language, path.getLast()));
				case "tim" -> Optional.of(team(language, path.getLast()));
				case "liga" -> Optional.of(league(language, path.getLast()));
				/* The link of whoever recommended the League carries his code and is the page of registration. */
				case "registracija" -> Optional.of(fixed(language, "registracija", "register"));
				default -> Optional.empty();
			};
			case 3 -> "kalendar/dan".equals(path.getFirst() + "/" + path.get(1)) ? day(language, path.getLast())
					: Optional.empty();
			default -> Optional.empty();
		};
	}

	private Page fixed(WhatACardSays language, String path, String key) {
		/* The calendar carries the year, and the owner gave its title whole: „BTL kalendar trka 2027 - to je pun naslov”
		   (27.12.2026). The year is the season the portal shows (`seasonShown`), so it changes by itself. */
		int year = Math.max(SeasonClock.FIRST_SEASON, ZonedDateTime.now(clock).withZoneSameInstant(SeasonClock.ZONE).getYear());
		String title = WhatAPageSays.say(language, "seo." + key + ".title", Map.of("year", String.valueOf(year)));

		return logo(language, "calendar".equals(key) ? title : withTheLeague(title),
				WhatAPageSays.say(language, "seo." + key + ".description", Map.of()), path, true);
	}

	private Optional<Page> day(WhatACardSays language, String asked) {
		try {
			LocalDate day = LocalDate.parse(asked);
			Map<String, String> values = Map.of("date", new WhatAnEventSays(language).day(day));

			return Optional.of(record(language, "calendarDay", values, "kalendar/dan/" + day));
		} catch (DateTimeException notADay) {
			return Optional.empty();
		}
	}

	private Page event(WhatACardSays language, String slug) {
		WhatAnEventSays says = new WhatAnEventSays(language);

		return events.at(slug, language)
				/* Its title is whole as well: the draft the owner accepted carries nothing after the town. */
				.map(shown -> new Page(language, says.title(shown.facts()), says.description(shown.facts()),
						"kalendar/" + shown.slug(), true, shown.card(),
						(language == WhatACardSays.SERBIAN ? "Kartica događaja: " : "Event card: ") + shown.facts().name()))
				.orElseGet(() -> missing(language, "event", "kalendar/" + slug));
	}

	private Page team(WhatACardSays language, String slug) {
		return db.sql("select t.name, coalesce(town.name, t.city), town.english_name, town.geonames_id"
						+ " from team t left join place town on town.id = t.place_id"
						+ " where t.slug = ?")
				.param(slug)
				.query((row, one) -> Map.of("name", row.getString(1), "city",
						language == WhatACardSays.SERBIAN ? row.getString(2)
								: Objects.toString(ForeignTowns.englishName(row.getObject(4, Long.class), row.getString(3)),
										row.getString(2))))
				.optional()
				.map(values -> record(language, "team", values, "tim/" + slug))
				.orElseGet(() -> missing(language, "team", "tim/" + slug));
	}

	private Page league(WhatACardSays language, String slug) {
		return db.sql("select name, season from league where slug = ? and season <= ?")
				.param(slug)
				.param(SeasonClock.theLatestSeasonOfAPublicLeague(ZonedDateTime.now(clock)))
				.query((row, one) -> Map.of("name", row.getString(1), "season", row.getString(2)))
				.optional()
				.map(values -> record(language, "league", values, "liga/" + slug))
				.orElseGet(() -> missing(language, "league", "liga/" + slug));
	}

	private static Page record(WhatACardSays language, String key, Map<String, String> values, String path) {
		return logo(language, withTheLeague(WhatAPageSays.say(language, "seo." + key + ".recordTitle", values)),
				WhatAPageSays.say(language, "seo." + key + ".recordDescription", values), path, true);
	}

	private static Page missing(WhatACardSays language, String key, String path) {
		return logo(language, withTheLeague(WhatAPageSays.say(language, "seo." + key + ".title", Map.of())),
				WhatAPageSays.say(language, "seo." + key + ".description", Map.of()), path, false);
	}

	private static Page logo(WhatACardSays language, String title, String description, String path, boolean found) {
		return new Page(language, title, description, path, found, null, null);
	}

	/** The name of the League after a title, once: a title that begins with it is left alone ({@code app/head.ts}). */
	private static String withTheLeague(String title) {
		return title.startsWith(CompetitorPreviewApi.SITE_NAME) ? title : title + " · " + CompetitorPreviewApi.SITE_NAME;
	}

	private String addressOf(WhatACardSays language, String path) {
		return portal.address() + "/" + language.code() + (path.isEmpty() ? "" : "/" + path);
	}

	private String block(Page page) {
		String own = addressOf(page.language(), page.path());
		String serbian = addressOf(WhatACardSays.SERBIAN, page.path());
		boolean inSerbian = page.language() == WhatACardSays.SERBIAN;
		List<String> tags = new ArrayList<>();

		tags.add("<title>" + CompetitorPreviewApi.escaped(page.title()) + "</title>");
		tags.add(CompetitorPreviewApi.named("description", page.description()));

		if (!page.found()) {
			tags.add(CompetitorPreviewApi.named("robots", "noindex"));
		}

		tags.add(link("canonical", "", own));
		tags.add(link("alternate", "sr", serbian));
		tags.add(link("alternate", "en", addressOf(WhatACardSays.ENGLISH, page.path())));
		tags.add(link("alternate", "x-default", serbian));
		tags.add(CompetitorPreviewApi.property("og:type", "website"));
		tags.add(CompetitorPreviewApi.property("og:site_name", CompetitorPreviewApi.SITE_NAME));
		tags.add(CompetitorPreviewApi.property("og:title", page.title()));
		tags.add(CompetitorPreviewApi.property("og:description", page.description()));
		tags.add(CompetitorPreviewApi.property("og:url", own));
		tags.add(CompetitorPreviewApi.property("og:locale", inSerbian ? "sr_RS" : "en_GB"));
		tags.add(CompetitorPreviewApi.property("og:locale:alternate", inSerbian ? "en_GB" : "sr_RS"));

		boolean card = page.card() != null;
		String image = portal.address() + (card ? page.card() : "/icon-512.png");
		String alt = card ? page.cardAlt() : inSerbian ? "Logo Balkanske trkačke lige" : "Logo of the Balkan Running League";

		tags.add(CompetitorPreviewApi.property("og:image", image));
		tags.add(CompetitorPreviewApi.property("og:image:type", card ? "image/jpeg" : "image/png"));
		tags.add(CompetitorPreviewApi.property("og:image:width", String.valueOf(card ? CompetitorCard.WIDTH : 512)));
		tags.add(CompetitorPreviewApi.property("og:image:height", String.valueOf(card ? CompetitorCard.HEIGHT : 512)));
		tags.add(CompetitorPreviewApi.property("og:image:alt", alt));
		tags.add(CompetitorPreviewApi.named("twitter:card", card ? "summary_large_image" : "summary"));
		tags.add(CompetitorPreviewApi.named("twitter:title", page.title()));
		tags.add(CompetitorPreviewApi.named("twitter:description", page.description()));
		tags.add(CompetitorPreviewApi.named("twitter:image", image));
		tags.add(CompetitorPreviewApi.named("twitter:image:alt", alt));

		return String.join("\n    ", tags) + "\n";
	}

	private static String link(String rel, String language, String address) {
		return "<link rel=\"" + rel + "\"" + (language.isEmpty() ? "" : " hreflang=\"" + language + "\"") + " href=\""
				+ CompetitorPreviewApi.escaped(address) + "\" />";
	}
}
