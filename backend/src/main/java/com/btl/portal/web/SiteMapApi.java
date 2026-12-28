package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.web.CompetitorPreviewApi.Words;
import com.btl.portal.web.PageDaysApi.PageDays;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.xml.stream.XMLOutputFactory;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamWriter;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * THE MAP OF THE SITE A SEARCH ENGINE READS: every address of the portal worth finding, in both languages.
 *
 * <p>Owner, 27.12.2026 (PDL, „prvi SEO paket ide u izradu, dakle korak 1 (mapa sajta, robots.txt”). What goes in and what
 * stays out is the plan he accepted ({@code btl-produkt/predlozi/seo/plan.md}, „Mapa sajta"): the standing screens, the
 * events still to come, the held ones where at least {@link #RUN_BY_AT_LEAST} members ran, the profiles, the teams and the
 * leagues; and not the trainings, which are one text every week.
 *
 * <p><b>Nothing here decides who may be shown.</b> The profiles are those {@link CompetitorCards} draws a card for, the
 * public list less the hidden ones, and the teams and the leagues are their own public lists, each asked as a visitor. So a
 * hidden profile and one whose fee has lapsed are out of the map from the moment they are out of the portal (PDL P23,
 * „Skriven profil izlazi i iz indeksiranja"; a hidden one still opens to members, whom a map does not speak to).
 *
 * <p><b>It is made anew for every question and kept nowhere on this server</b>; whoever asked may keep it for
 * {@link #KEPT_FOR}, and that hour is the longest a profile that was hidden can still stand in a copy of it. A second place
 * that keeps it would add its own hour to this one.
 *
 * <p><b>Outside {@code /api} on purpose</b>, at the address a search engine looks for it. The chain for everything else
 * ({@code ApiSecurity}) works out nobody's session, so the map cannot differ by who asks. {@code frontend/nginx.conf} is the
 * way in and carries the limit.
 *
 * <p><b>Which addresses of the portal are in and which are not is decided in one file,</b>
 * {@code frontend/src/app/siteMapAddresses.json}, held from both ends: {@code siteMapAddresses.test.ts} demands a decision
 * on every address the router serves, and {@code SiteMapApiTest} demands that this class write exactly the ones decided in.
 */
@RestController
class SiteMapApi {

	static final String ASKED_AT = "/sitemap.xml";

	/** The one canonical origin, as {@code SITE_ORIGIN} in {@code head.ts}: production's, on QA as well. */
	static final String ORIGIN = "https://balkanskatrkackaliga.net";

	/**
	 * How many members have to have run a held event for it to stand in the map. A proposal of the plan (27.12.2026) and
	 * not a number of the owner's: of 1364 held events on that day 634 had one member, and 259 had five or more.
	 */
	static final int RUN_BY_AT_LEAST = 5;

	static final Duration KEPT_FOR = Duration.ofHours(1);

	/** The standing screens, below the language, as the router writes them; the empty one is the front page. */
	static final List<String> WRITTEN = List.of("", "kalendar", "takmicari", "tabela", "top-liste", "lige", "timovi",
			"pravilnik", "registracija", "politika-privatnosti", "uslovi-koriscenja");

	private static final String THE_MAP = "http://www.sitemaps.org/schemas/sitemap/0.9";

	private static final String XHTML = "http://www.w3.org/1999/xhtml";

	private final JdbcClient db;
	private final CompetitorApi competitors;
	private final TeamApi teams;
	private final LeagueApi leagues;
	private final PageDaysApi pageDays;
	private final Clock clock;

	SiteMapApi(JdbcClient db, CompetitorApi competitors, TeamApi teams, LeagueApi leagues, PageDaysApi pageDays, Clock clock) {
		this.db = db;
		this.competitors = competitors;
		this.teams = teams;
		this.leagues = leagues;
		this.pageDays = pageDays;
		this.clock = clock;
	}

	/**
	 * One screen of the portal, in every language it has.
	 *
	 * @param changedOn the day its text last changed, or null where the portal does not know one. It is known of the three
	 *                  written pages only. {@code btl_event.changed_at} is not such a day: the migration that added it gave
	 *                  every event its own moment, and a result entered later changes the page and not the column.
	 */
	private record Screen(Function<Words, String> in, LocalDate changedOn) {

		static Screen at(String below) {
			return new Screen(language -> "/" + language.code() + "/" + below, null);
		}
	}

	@GetMapping(ASKED_AT)
	ResponseEntity<byte[]> map() throws XMLStreamException {
		return ResponseEntity.ok()
				/* `text/xml` and not `application/xml`: the two are one type (RFC 7303), and this is the one nginx compresses. */
				.contentType(new MediaType(MediaType.TEXT_XML, StandardCharsets.UTF_8))
				.cacheControl(CacheControl.maxAge(KEPT_FOR).cachePublic())
				.body(written(screens()));
	}

	private List<Screen> screens() {
		List<Screen> screens = new ArrayList<>();
		Map<String, LocalDate> changed = new HashMap<>();

		for (PageDays page : pageDays.days()) {
			changed.put(page.slug(), page.lastChangedOn());
		}

		for (String below : WRITTEN) {
			screens.add(new Screen(language -> "/" + language.code() + (below.isEmpty() ? "" : "/" + below),
					changed.get(below)));
		}

		events().forEach(slug -> screens.add(Screen.at("kalendar/" + slug)));
		competitors.competitors(null).stream().filter(his -> !his.profileHidden())
				.forEach(his -> screens.add(new Screen(language -> CompetitorPreviewApi.profilePath(his.memberNumber(),
						his.firstName() + " " + his.lastName(), language), null)));
		teams.teams(null, null).getBody().forEach(team -> screens.add(Screen.at("tim/" + team.slug())));
		leagues.leagues(null, null).getBody().forEach(league -> screens.add(Screen.at("liga/" + league.slug())));

		return screens;
	}

	/**
	 * Every event not yet over, to the day of its last race, today's among them, and the held ones enough members ran, by the runs the portal shows
	 * ({@link ResultApi#aRunIsServed}): a member with two races at one event is one member. No training is either.
	 */
	private List<String> events() {
		ZonedDateTime now = ZonedDateTime.now(clock).withZoneSameInstant(SeasonClock.ZONE);

		return db.sql("select e.slug from btl_event e where e.kind <> 'training' and (e.date >= :today"
						+ " or exists (select 1 from race last where last.event_id = e.id and last.date >= :today)"
						+ " or (select count(distinct r.competitor_id) from result r join race ra on ra.id = r.race_id"
						+ " where ra.event_id = e.id and " + ResultApi.aRunIsServed("r.competitor_id", "r.race_date", now)
						+ ") >= :enough) order by e.date, e.id")
				.param("today", now.toLocalDate())
				.param("enough", RUN_BY_AT_LEAST)
				.query(String.class)
				.list();
	}

	/**
	 * The map as a search engine reads it: an address in each language, and beside each the same set of its languages, with
	 * Serbian for whoever reads neither ({@code x-default}), as {@code applyHead} writes them into the page itself.
	 */
	private static byte[] written(List<Screen> screens) throws XMLStreamException {
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();
		XMLStreamWriter out = XMLOutputFactory.newFactory().createXMLStreamWriter(bytes, "UTF-8");

		out.writeStartDocument("UTF-8", "1.0");
		out.writeStartElement("urlset");
		out.writeDefaultNamespace(THE_MAP);
		out.writeNamespace("xhtml", XHTML);

		for (Screen screen : screens) {
			for (Words language : Words.values()) {
				out.writeStartElement("url");
				element(out, "loc", ORIGIN + screen.in().apply(language));

				if (screen.changedOn() != null) {
					element(out, "lastmod", screen.changedOn().toString());
				}

				for (Words other : Words.values()) {
					alternate(out, other.code(), screen.in().apply(other));
				}

				alternate(out, "x-default", screen.in().apply(Words.SERBIAN));
				out.writeEndElement();
			}
		}

		out.writeEndDocument();
		out.close();

		return bytes.toByteArray();
	}

	private static void element(XMLStreamWriter out, String name, String text) throws XMLStreamException {
		out.writeStartElement(name);
		out.writeCharacters(text);
		out.writeEndElement();
	}

	private static void alternate(XMLStreamWriter out, String language, String path) throws XMLStreamException {
		out.writeEmptyElement("xhtml", "link", XHTML);
		out.writeAttribute("rel", "alternate");
		out.writeAttribute("hreflang", language);
		out.writeAttribute("href", ORIGIN + path);
	}
}
