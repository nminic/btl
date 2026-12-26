package com.btl.portal;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.net.URI;
import java.net.URISyntaxException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * WHAT TIME IT IS, as a bean rather than as a call to a static method, and the ONE place on this
 * server that asks the machine.
 *
 * <p>The league's own calendar never needed a clock of its own: {@code SeasonClock} is written so
 * that every one of its questions takes the moment as an argument, so it has been measurable at any
 * date since the day it was written. Everything else asks this bean.
 *
 * <p><b>Every reading of the time on this server comes through here</b> (owner, 05.12.2026, ADL
 * „Faza 0: sva čitanja pravog sata na serveru prelaze na zajednički sat"). Until that day five did
 * not: signing in and the change of a password read {@code Instant.now()} to decide a lock, the
 * filter that reads the session cookie read it to decide whether the session is still open, and
 * the two routes that open a link read it to decide whether the link has run out - so the
 * invitation of a member was given its end by this bean and judged by the machine.
 * {@code TheServerReadsOnlyThisClockTest} holds that no compiled class of the portal but this one
 * calls the machine's clock, and it asks the compiled classes rather than the source, so a static
 * import or {@code Instant::now} is seen as well.
 *
 * <p><b>And the moments the DATABASE used to write for the portal are written from here too.</b>
 * A session, a link to set a new password and an account were inserted with their moments left to
 * the defaults of V18 and V72 ({@code now()} and {@code now() + interval ...}), and then compared
 * in Java with this bean: a pinned day a year ahead of the machine would have ended every session
 * the moment it was opened. Those inserts now name their moments, and so does the spending of a
 * link ({@code used_at}), because V18 also holds the moments of one link against each other
 * ({@code expires_at > created_at}, {@code used_at >= created_at}) and a row begun by one clock and
 * ended or spent by the other is refused on a pinned day on the wrong side of the machine's. The
 * defaults stay in the schema, unused by the portal; {@code AuthenticationConstraintsTest} holds
 * that the two spellings of thirty days and of one hour still agree.
 *
 * <p><b>What does NOT come through here, written down rather than left to be found:</b>
 * <ul>
 *   <li>{@code now()} in SQL that is a mark and never a condition: {@code published_at},
 *       {@code email_confirmed_at}, {@code used_at}, {@code decided_at} and the like, read for
 *       whether they are there or to put rows of one source in order, and every column default
 *       nobody compares with a moment from Java.</li>
 *   <li>The modification time of a file on disk, which {@code ThePicturesFolderIsSwept} compares
 *       with this bean: it is the operating system's clock.</li>
 *   <li>Libraries: the {@code Expires} that Spring's {@code ResponseCookie} writes beside
 *       {@code Max-Age}, the time stamps of the log, the container's own headers.</li>
 *   <li>Spring's scheduler. A {@code @Scheduled(cron = ...)} fires by the machine's clock, so the
 *       freezing of a season at 16:00 on the first of January does not fire on a pinned day; and a
 *       pass with {@code initialDelay = 0} ({@code ASeasonFreezes}, {@code OldPicturesAreCleaned})
 *       runs the moment the server starts, at the pinned day. What a stack that pins the day does
 *       about either is the e2e stack's own work (phase 0, its second change), not this class's.</li>
 * </ul>
 *
 * <p><b>THE DAY CAN BE PINNED, AND ONLY WHERE NOTHING IS DEPLOYED.</b> {@code btl.clock.pinned},
 * an ISO-8601 moment with its offset ({@code 2027-11-22T10:00:00+01:00}), makes this clock start at
 * that moment and run from there; empty or absent, it is the machine's. Production never sets it,
 * and neither does QA: {@code ThePinnedClockReachesNoDeployedStackTest} fails if either stack in
 * {@code deploy/} names it (ADL, 05.12.2026, „čuvar nad oba compose fajla"). A value that is not
 * such a moment stops the server from starting, and a pinned clock is said once in the log.
 *
 * <p><b>AND A PINNED CLOCK ON AN ADDRESS OF THE LEAGUE STOPS THE SERVER FROM STARTING</b> (owner,
 * 06.12.2026, chosen among the options offered, ADL „Server odbija da se pokrene sa pomerenim satom
 * kad je adresa portala produkcijska ili QA"). The guard over the compose files cannot see a pinned
 * clock set by hand on the host: {@code docker run -e}, a compose file edited there, a second
 * {@code -f}, a profile, a mounted file of settings. Any of them would freeze a season in the second
 * the server starts ({@code ASeasonFreezes}, {@code initialDelay = 0}), sweep unconfirmed accounts
 * within the hour, and from QA carry the frozen season to production. So when {@code btl.clock.pinned}
 * is set and {@code btl.portal.address} names {@value #THE_LEAGUES_DOMAIN} or any host under it, in
 * any case and with any port, this bean refuses to be made and the context does not start.
 * <ul>
 *   <li><b>Where the check stands is the point.</b> It is in the factory of the one {@code Clock}, so a
 *       pinned clock on such an address never exists and nothing can read it: no scheduled pass, no
 *       write, nothing that runs before the context is ready. {@code APinnedClockOnTheLeaguesAddressFreezesNothingTest}
 *       measures that by behaviour: the server refused on production's address leaves no season frozen,
 *       and the same server on another address freezes it.</li>
 *   <li><b>The address is the one Spring resolves</b>, so {@code BTL_PORTAL_ADDRESS} in the environment
 *       counts as much as the file; and where nothing sets it, it is what {@code application.properties}
 *       ships, which is production's, so a pinned clock that forgot the address is refused too.</li>
 *   <li><b>The domain is not a list of the stacks.</b> {@code ThePinnedClockNeverStartsOnTheLeaguesAddressTest}
 *       reads the address the backend of every {@code deploy/compose.*.yml} really gets and hands it to
 *       this check, so a stack given an address the check would let through fails there.</li>
 *   <li><b>An address whose host cannot be read is refused too</b> (review of PR 881, SREDNJI 1), because a
 *       browser reads such an address more kindly than a parser does and may land on the league's server:
 *       no host at all ({@code https:///balkanskatrkackaliga.net}), a backslash
 *       ({@code https://balkanskatrkackaliga.net\}), anything {@link java.net.URI} cannot parse, a host in
 *       percent-encoding, and a scheme followed by ONE slash ({@code https:/qa.balkanskatrkackaliga.net}), which a
 *       browser reads as {@code https://qa.balkanskatrkackaliga.net} and {@link java.net.URI} reads as the host
 *       {@code https} (review of PR 883, SREDNJI 1). That is the safe side of the same decision, not a new one: a
 *       pinned clock is refused where the host is the league's or cannot be told not to be. <b>The parser is also
 *       stricter than a browser in the other direction</b> (review of PR 883, NIZAK 5): {@link java.net.URI} gives no
 *       host for a name with an underscore or whose last label is all digits ({@code https://btl_e2e.test},
 *       {@code https://portal.123}), so those are refused with a pinned clock although a browser reads them
 *       cleanly. No address any stack ships has either, and refusing is the side the decision chose.</li>
 *   <li><b>What it does not refuse, written down:</b> a pinned clock on an address whose host is read
 *       cleanly and is outside the league's domain, a name that only resembles it included
 *       ({@code alkanskatrkackaliga.net}). That is the decision as taken: it names production and QA, the
 *       domain and its subdomains, and nothing wider.</li>
 * </ul>
 * The refusal names both settings and the address, and not the pinned moment.
 *
 * <p><b>The moment has a range, and the range is the author's reasoning and not an owner's decision</b>
 * (review of PR 880, bezbednosni NIZAK 3): a year from {@value #EARLIEST_YEAR} to {@value #LATEST_YEAR}.
 * Any moment {@link OffsetDateTime#parse} takes starts the server, and a year of +999999999 then breaks every
 * sign-in and write on {@code timestamptz}, whose upper limit is the year 294276. The server refuses at the
 * start instead, naming the range and not the value.
 *
 * <p><b>It runs and does not stand.</b> {@code Clock.offset}, with the distance worked out once
 * when the bean is made: a clock that stood would never let a fifteen minute lock run out or a
 * session be renewed, every write of one run would carry one moment, and a hold taken by
 * {@code HoldingAnItem} and never freed would hold for ever.
 *
 * <p><b>What this hands out is an INSTANT, and the zone on it is the machine's.</b> Nothing may read
 * that zone to decide a season: the server may be anywhere and the league is not, so whoever asks
 * what season it is re-reads the instant in {@code SeasonClock.ZONE}. That is the same sentence
 * {@code SeasonClock} already carries about freezing a season, and it is written down once.
 */
@Configuration
public class WhatTimeItIs {

	private static final Logger LOG = LoggerFactory.getLogger(WhatTimeItIs.class);

	/** The league's own domain: production is this host, QA and {@code www} are under it. */
	static final String THE_LEAGUES_DOMAIN = "balkanskatrkackaliga.net";

	/** The first year a pinned moment may name: the author's reasoning, written down above. */
	static final int EARLIEST_YEAR = 1900;

	/** The last year a pinned moment may name: four digits, far below what {@code timestamptz} holds. */
	static final int LATEST_YEAR = 9999;

	/** A scheme and one slash, which is what is left of {@code scheme://} once the second slash is missing. */
	private static final Pattern A_SCHEME_AND_ONE_SLASH = Pattern.compile("^[A-Za-z][A-Za-z0-9+.-]*:/");

	@Bean
	Clock clock(@Value("${btl.clock.pinned:}") String pinned, @Value("${btl.portal.address}") String address) {
		return startingAt(pinned, address, Clock.systemDefaultZone());
	}

	/**
	 * The machine's clock when {@code pinned} is empty, and otherwise a clock that reads
	 * {@code pinned} now and runs at the machine's pace from here on.
	 *
	 * @throws IllegalStateException when {@code pinned} is set and {@code address} is the league's,
	 *                               which is what stops the server
	 * @throws java.time.format.DateTimeException when {@code pinned} is not an ISO-8601 moment with
	 *                                            its offset, which is what stops the server
	 */
	static Clock startingAt(String pinned, String address, Clock machine) {
		if (pinned == null || pinned.isBlank()) {
			return machine;
		}

		if (isTheLeagues(address)) {
			throw new IllegalStateException("this server refuses to start: btl.clock.pinned is set and"
					+ " btl.portal.address is " + address + ", an address of the league (production or QA),"
					+ " where a pinned clock would freeze seasons and sweep accounts by a day that is not"
					+ " today; unset btl.clock.pinned (BTL_CLOCK_PINNED)");
		}

		if (hostOf(address) == null) {
			throw new IllegalStateException("this server refuses to start: btl.clock.pinned is set and"
					+ " btl.portal.address is " + address + ", whose host cannot be read cleanly, so it cannot"
					+ " be told not to be an address of the league (production or QA); give btl.portal.address"
					+ " as https://<host>, or unset btl.clock.pinned (BTL_CLOCK_PINNED). java.net.URI is stricter"
					+ " than a browser: it gives no host for an underscore in a name or a last label of digits");
		}

		OffsetDateTime moment = OffsetDateTime.parse(pinned.strip());

		if (moment.getYear() < EARLIEST_YEAR || moment.getYear() > LATEST_YEAR) {
			throw new IllegalStateException("this server refuses to start: btl.clock.pinned names a year outside "
					+ EARLIEST_YEAR + " to " + LATEST_YEAR + ", which the database cannot hold for every write");
		}

		Instant at = moment.toInstant();

		LOG.warn("the clock of this server is PINNED: it read {} when it started and runs from there"
				+ " (btl.clock.pinned); no deployed stack may set this", at);

		return Clock.offset(machine, Duration.between(machine.instant(), at));
	}

	/**
	 * The host of {@code address} as a parser reads it, or {@code null} when it cannot be read cleanly: no
	 * host, a backslash, an address {@link java.net.URI} refuses, a host in percent-encoding. An address
	 * without a scheme is read as {@code https://<address>}. The case, the port, a trailing dot, a path, a
	 * query and a user are the parser's to take off.
	 */
	static String hostOf(String address) {
		String text = address.strip();

		if (!text.contains("://")) {
			/* `https:/qa.balkanskatrkackaliga.net` is `https://` and a host to a browser, and to java.net.URI it is the
			   scheme https with a path, so it would be read as a host "https" and let through. */
			if (A_SCHEME_AND_ONE_SLASH.matcher(text).find()) {
				return null;
			}

			text = "https://" + text;
		}

		if (text.indexOf('\\') >= 0) {
			return null;
		}

		try {
			// URI#getHost is null or a non-empty name, never blank (probed), so no blank check.
			return new URI(text).getHost();
		}
		catch (URISyntaxException unreadable) {
			return null;
		}
	}

	/**
	 * Whether the host of {@code address} is {@link #THE_LEAGUES_DOMAIN} or a host under it, read
	 * without its case, its port and a trailing dot, each of which still reaches the same server. An address
	 * whose host cannot be read is not the league's by this question; {@link #hostOf} is what tells it.
	 */
	static boolean isTheLeagues(String address) {
		String read = hostOf(address);

		if (read == null) {
			return false;
		}

		String host = read;

		while (host.endsWith(".")) {
			host = host.substring(0, host.length() - 1);
		}

		host = host.toLowerCase(Locale.ROOT);

		return host.equals(THE_LEAGUES_DOMAIN) || host.endsWith("." + THE_LEAGUES_DOMAIN);
	}


}
