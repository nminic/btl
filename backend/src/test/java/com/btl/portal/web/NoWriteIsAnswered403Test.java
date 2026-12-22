package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.core.MethodParameter;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * NO WRITE OF THE PORTAL IS ANSWERED 403 ONCE IT CARRIES A TOKEN THE SERVER ISSUED, ASKED OF EVERY WRITE THE
 * DISPATCHER MAPS AND OF THREE CALLERS (PENDING, PR 928, low 3).
 *
 * <p><b>The reader this holds up.</b> {@code frontend/src/pages/account/askTheServer.ts} sends a write once more
 * when it is answered 403 and the cookie jar now holds another token than the one the request carried. That is safe
 * for exactly one reason, written there: a 403 is {@code CsrfFilter}'s, which refuses before any route runs, so
 * nothing was written, and no route of the portal answers 403 for a right it lacks (ADL A8, owner 13.09.2026:
 * „Odbijanje zbog prava je 404, ne 403"; the numbers are 401 and 404). Until now that rested on a search of the
 * backend and of nginx done by a reviewer and on nothing that fails: a route that answered 403 would have been
 * written twice, silently, by a member's single press. This is the thing that fails.
 *
 * <p><b>The question is asked of behaviour and not of the text of the source.</b> A search for {@code FORBIDDEN},
 * {@code SC_FORBIDDEN} or {@code 403} in the sources finds the spellings somebody thought of, and a refusal can reach
 * the answer through a status written by a handler, by {@code sendError}, by {@code ResponseStatusException}, by an
 * exception a handler advice maps, or by an {@code AccessDeniedException} thrown anywhere under the filter chain,
 * whose handler is Spring's and answers 403. So each write is sent, with a token the filter accepts (the one thing a
 * 403 of {@code CsrfFilter} depends on, so that this measures the rest), and the answer is read off the response.
 *
 * <p><b>The sweep is derived from the dispatcher</b> ({@link RequestMappingHandlerMapping}, the same question
 * {@code RightsAtTheDoorTest} asks): a write mapped tomorrow is sent without having been named, and nothing here is a
 * list to remember. A mapping that limits no verb answers every write, so it is sent all of them.
 *
 * <p><b>Three callers, and each is a different door.</b> Nobody signed in (answered 401 by the chain), a competitor
 * who holds nothing (refused 404 by the door of every route that asks for a right) and the superadmin who holds every
 * right, so that the handlers behind the door are reached too and a 403 raised by one of them is seen. A variable of an address that the handler declares as a number ({@code @PathVariable long}, which is what the routes behind the door take) is given digits no row has, and a variable that takes text is given a word, so that the superadmin is answered by the handler (404 for a row that is not there) and not by the conversion of the variable (400). The request is
 * an empty JSON object: a 400, a 415 or a 404 is the answer of a route that read nothing useful, and is not what this
 * asks; only the number 403 is. <b>What that reaches, named:</b> the door, the chain and every handler that is called with
 * an empty document (a body that fails Bean Validation, and a multipart route that wants a file, are answered before
 * the handler and its own refusals are not seen here); a refusal written inside a handler that only a full, valid
 * request reaches is held by that route's own cases, which assert its numbers, and by A8.
 *
 * <p><b>What it deliberately does not ask:</b> {@code OPTIONS} and the safe verbs. The frontend sends a write only
 * with {@code POST}, {@code PUT} or {@code DELETE}, and {@code OPTIONS} is shut by {@code ApiSecurity} for every
 * address under {@code /api} by name; a 403 of the safe verbs is never sent again. A write of a verb the portal does
 * not map ({@code PATCH}) is the dispatcher's own 405 or 404, and is not a route.
 *
 * <p><b>Measured by mutation:</b> the refusal of {@code RightsAtTheDoor} written as {@code FORBIDDEN} instead of
 * {@code NOT_FOUND} falls here on every route the door decides, which no other case does by number alone, since each
 * of them names the route it asks about; and a handler that answers 403 to an empty document falls on its own address.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class NoWriteIsAnswered403Test {

	private static final String A_COMPETITOR = "takmicar-bez-prava@primer.rs";

	private static final String THE_SUPERADMIN = "superadmin-svih-prava@primer.rs";

	/** The word a variable of an address is given when its handler takes text: the sweeps' own, and not a key, so no route finds a row. */
	private static final String NOT_AN_ID = "nije-kljuc";

	/**
	 * The digits a variable of an address is given when its handler takes a number ({@code @PathVariable long}, as the
	 * routes behind the door do on purpose): a word there is answered 400 before the handler runs, so the superadmin
	 * would never reach it. The digits fit an {@code int} too, and no row of the test database has this key.
	 */
	private static final String NO_ROW_HAS_THIS_KEY = "999999999";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	/** The dispatcher, asked which writes exist rather than told. */
	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping mappings;

	private Cookie competitor;

	private Cookie superadmin;

	@BeforeEach
	void twoSignedInCallers() {
		competitor = signedIn(A_COMPETITOR, "competitor");
		superadmin = signedIn(THE_SUPERADMIN, "superadmin");
	}

	private Cookie signedIn(String email, String role) {
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Probni', 'Probic', ?, (select id from role where code = ?))")
				.params(email, role).update();

		return aFreshSession(email);
	}

	/**
	 * A session the server has not yet ended, for an account that exists. Asked again before EVERY write, because some
	 * writes end the sessions of the caller (signing out, a new password) and the sweep runs in one transaction: with a
	 * session made once, every write that sorts after the first of those ({@code /api/sponsors}, {@code /api/teams}, ...)
	 * was answered 401 by the chain to the competitor and to the superadmin alike, and the handlers behind the door were
	 * not reached for them.
	 */
	private Cookie aFreshSession(String email) {
		SecretToken session = SecretToken.fresh();
		Instant now = Instant.now();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))), Timestamp.from(now),
						Timestamp.from(now.plus(SessionLife.LASTS)))
				.update();

		return new Cookie(SessionCookie.NAME, session.secret());
	}

	/** One write: the verb it is sent with and the address it is sent to. */
	private record Write(HttpMethod how, String where) {

		@Override
		public String toString() {
			return how + " " + where;
		}
	}

	private static final Set<HttpMethod> THE_WRITES = Set.of(HttpMethod.POST, HttpMethod.PUT, HttpMethod.DELETE);

	/** The writes the dispatcher maps, a word where an address has a variable; a mapping limiting no verb is sent every one. */
	private List<Write> everyWriteTheDispatcherMaps() {
		Set<Write> found = new LinkedHashSet<>();

		for (Map.Entry<RequestMappingInfo, HandlerMethod> mapped : mappings.getHandlerMethods().entrySet()) {
			RequestMappingInfo info = mapped.getKey();
			Set<RequestMethod> declared = info.getMethodsCondition().getMethods();
			Stream<HttpMethod> verbs = declared.isEmpty() ? THE_WRITES.stream()
					: declared.stream().map(one -> HttpMethod.valueOf(one.name())).filter(THE_WRITES::contains);

			verbs.forEach(how -> info.getPathPatternsCondition().getPatternValues()
					.forEach(pattern -> found.add(new Write(how, filledIn(pattern, mapped.getValue())))));
		}

		return found.stream().sorted(java.util.Comparator.comparing(Write::where).thenComparing(one -> one.how().name())).toList();
	}

	/** An address with each variable given a value of the type its handler declares for it, a word where it takes text. */
	private static String filledIn(String pattern, HandlerMethod handler) {
		java.util.regex.Matcher variable = java.util.regex.Pattern.compile("\\{([^/}:]*)[^/}]*\\}").matcher(pattern);
		StringBuilder filled = new StringBuilder();

		while (variable.find()) {
			variable.appendReplacement(filled, takesANumber(handler, variable.group(1)) ? NO_ROW_HAS_THIS_KEY : NOT_AN_ID);
		}

		variable.appendTail(filled);

		return filled.toString().replace("**", NOT_AN_ID);
	}

	/** Whether the handler declares the variable of that name as a number: asked of the parameter, not guessed from the name. */
	private static boolean takesANumber(HandlerMethod handler, String name) {
		for (MethodParameter parameter : handler.getMethodParameters()) {
			PathVariable declared = parameter.getParameterAnnotation(PathVariable.class);

			if (declared == null) {
				continue;
			}

			String called = !declared.name().isEmpty() ? declared.name()
					: !declared.value().isEmpty() ? declared.value() : parameter.getParameterName();

			if (name.equals(called)) {
				Class<?> type = parameter.getParameterType();

				return Number.class.isAssignableFrom(type) || type == long.class || type == int.class || type == short.class;
			}
		}

		return false;
	}

	private int answered(Write write, Cookie caller) throws Exception {
		if (caller == competitor) {
			caller = aFreshSession(A_COMPETITOR);
		} else if (caller == superadmin) {
			caller = aFreshSession(THE_SUPERADMIN);
		}

		MockHttpServletRequestBuilder asking = request(write.how(), write.where()).with(csrf())
				.contentType(MediaType.APPLICATION_JSON).content("{}");

		return http.perform(caller == null ? asking : asking.cookie(caller)).andReturn().getResponse().getStatus();
	}

	@Test
	void noWriteIsAnswered403WhoeverAsksAndWhateverTheDoorSays() throws Exception {
		List<Write> writes = everyWriteTheDispatcherMaps();

		/* THE FLOOR UNDER "EVERY": a sweep that found nothing, or only one verb, asks about nothing. */
		assertThat(writes).as("the dispatcher maps no write at all, so this asks about nothing").hasSizeGreaterThan(20);
		assertThat(writes.stream().map(Write::how).distinct().toList())
				.as("the writes the portal maps are POST, PUT and DELETE, and one of them is missing from the sweep")
				.containsExactlyInAnyOrder(HttpMethod.POST, HttpMethod.PUT, HttpMethod.DELETE);

		List<String> answered403 = new ArrayList<>();
		long competitorKnown = 0;
		long superadminKnown = 0;

		for (Write write : writes) {
			int asNobody = answered(write, null);

			if (asNobody == 403) {
				answered403.add(write + " asked by nobody");
			}

			for (Cookie caller : new Cookie[] { competitor, superadmin }) {
				int status = answered(write, caller);

				if (status == 403) {
					answered403.add(write + " asked by " + (caller == competitor ? "a competitor" : "the superadmin"));
				}

				if (status != asNobody) {
					competitorKnown += caller == competitor ? 1 : 0;
					superadminKnown += caller == superadmin ? 1 : 0;
				}
			}
		}

		/* THE SPOT BETWEEN THIS SWEEP AND ITS CALLERS (PR 947, medium S2): the cookie `answered` sends is made there, and a
		 * session the server does not know turns both callers into nobody, so every write is answered as to nobody and no
		 * handler is asked on their behalf. The callers are therefore asked of the sweep itself: each of them was answered
		 * something else than nobody was, on some write (some writes are public, so "not 401" would say nothing). */
		assertThat(competitorKnown).as("writes the competitor was answered otherwise than nobody, by the sweep itself").isPositive();
		assertThat(superadminKnown).as("writes the superadmin was answered otherwise than nobody, by the sweep itself").isPositive();

		assertThat(answered403)
				.as("a write that is answered 403 is sent a second time by the portal when the cookie jar changed under it"
						+ " (askTheServer.ts), and a route that wrote before it answered would be written twice; the numbers"
						+ " are 401 and 404 (ADL A8)")
				.isEmpty();
	}

	/**
	 * THE TWO CALLERS ARE SIGNED IN, ASKED OF THE SERVER AND NOT TAKEN FROM THE SET-UP (PENDING, PR 929, medium 1).
	 * A cookie of a session the server does not know makes both of them nobody: the sweep above would still be green,
	 * and would measure the chain for three nobodies and never the handlers behind the door. The same address is asked
	 * of nobody, which the chain answers 401, and of each caller with a session made as the sweep makes it, which it
	 * does not.
	 */
	@Test
	void theTwoCallersAreSignedInAndNotNobodyUnderAnotherName() throws Exception {
		assertThat(http.perform(request(HttpMethod.GET, "/api/me")).andReturn().getResponse().getStatus())
				.as("nobody signed in").isEqualTo(401);

		for (String email : List.of(A_COMPETITOR, THE_SUPERADMIN)) {
			assertThat(http.perform(request(HttpMethod.GET, "/api/me").cookie(aFreshSession(email))).andReturn()
					.getResponse().getStatus()).as("%s with a session of the kind the sweep makes", email)
					.isNotEqualTo(401);
		}
	}

	/**
	 * AND THE SWEEP SEES A 403 WHEN THERE IS ONE: a write sent WITHOUT the token is refused by the filter whose answer
	 * the sweep above takes out of the question, so this is the same request asked the other way, and what it measures is
	 * that the number is read from the answer of the chain and not from something the sweep assumed. Without it a sweep
	 * that always read 401 would be green.
	 */
	@Test
	void theSweepReadsTheNumberOfTheChainWhichIsA403ForAWriteWithoutTheToken() throws Exception {
		Write one = everyWriteTheDispatcherMaps().get(0);

		assertThat(http.perform(request(one.how(), one.where()).cookie(superadmin)).andReturn().getResponse().getStatus())
				.as("%s sent with no token is the one 403 the portal answers on purpose, CsrfFilter's", one)
				.isEqualTo(403);
		assertThat(answered(one, superadmin)).as("%s sent with a token", one).isNotEqualTo(403);
	}
}
