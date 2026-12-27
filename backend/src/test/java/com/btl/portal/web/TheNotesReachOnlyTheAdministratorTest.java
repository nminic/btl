package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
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
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * A NOTE OF THE ADMINISTRATION COMES OUT OF NO ADDRESS A MEMBER OR A MODERATOR CAN READ (owner, P21: „interne beleške o
 * članu vidljive samo administraciji”).
 *
 * <p>Asked in two ways, and neither is a list of addresses. <b>Every address the dispatcher reads from</b> is asked by a
 * visitor, by the member the note is about and by a moderator holding every tick there is, with everything the address can
 * name put in it, and neither the words nor the name of whoever wrote them may stand in the answer. The superadmin asks
 * the same addresses the same way, and he is the floor: the notes DO come out for him, at two addresses.
 *
 * <p><b>And the table is read in one file</b>, whose every handler wears {@link OnlyTheSuperadmin}. This is what covers
 * what the first way cannot reach: a write that answers with a body, an address asked with a filter, and an answer that
 * would say only that there IS a note.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class TheNotesReachOnlyTheAdministratorTest {

	/** Words that stand nowhere else in the database. */
	private static final String THE_WORDS = "OZNAKA-INTERNE-BELESKE";

	/** The name frozen beside the note, which no account and no member carries. */
	private static final String WHOEVER_WROTE_IT = "Zapisnicarka Zapisnicaric";

	private static final String A_VISITOR = "a visitor";

	private static final String THE_MEMBER = "clan-o-kom-se-pise@primer.rs";

	private static final String A_MODERATOR = "moderator-sa-svim-pravima-beleske@primer.rs";

	private static final String THE_SUPERADMIN = "superadmin-beleske@primer.rs";

	private static final String THE_NUMBER = "000981";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping mappings;

	private final Map<String, SecretToken> sessions = new LinkedHashMap<>();

	private long he;

	private long note;

	@BeforeEach
	void aMemberWithANoteAndEverybodyWhoMightReadIt() {
		he = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, 'Sporni', 'Slucaj', 'M', date '1990-05-05',"
						+ " (select id from place where rank = 1), 2027, substr(md5('sporni'), 1, 16), '', false, 'none', 'Otac',"
						+ " 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(THE_NUMBER).query(Long.class).single();
		HeldOn.season(db, he, 2027, "feeExempt");
		note = db.sql("insert into competitor_note (competitor_id, body, written_at, written_by_name)"
						+ " values (?, ?, now(), ?) returning id")
				.params(he, THE_WORDS, WHOEVER_WROTE_IT).query(Long.class).single();

		account(THE_MEMBER, "competitor", he);
		account(A_MODERATOR, "moderator", null);
		account(THE_SUPERADMIN, "superadmin", null);

		assertThat(db.sql("insert into account_admin_right (account_id, right_code)"
						+ " select (select id from account where email = ?), code from admin_right").param(A_MODERATOR).update())
				.as("every tick there is").isPositive();
	}

	@Test
	void noAddressAnswersANoteToAnybodyButTheSuperadmin() throws Exception {
		Set<String> addresses = everyAddressThatIsRead();
		Set<String> seen = new TreeSet<>();
		Map<String, Integer> let = new LinkedHashMap<>();

		assertThat(addresses).as("a sweep that found nothing asks about nothing").hasSizeGreaterThan(40);

		for (String who : List.of(A_VISITOR, THE_MEMBER, A_MODERATOR, THE_SUPERADMIN)) {
			for (String address : addresses) {
				MockHttpServletResponse answer = read(address, who);
				String said = answer.getContentAsString(StandardCharsets.UTF_8);

				if (answer.getStatus() == 200) {
					let.merge(who, 1, Integer::sum);
				}

				if (said.contains(THE_WORDS) || said.contains(WHOEVER_WROTE_IT)) {
					seen.add(who + " " + address);
				}
			}
		}

		/* THE CALLERS ARE WHO THEY ARE SAID TO BE: each is let through more doors than the one before him, so none of them
		   was asked as nobody. */
		assertThat(let.get(A_VISITOR)).isLessThan(let.get(THE_MEMBER));
		assertThat(let.get(THE_MEMBER)).isLessThan(let.get(A_MODERATOR));
		assertThat(let.get(A_MODERATOR)).isLessThan(let.get(THE_SUPERADMIN));

		assertThat(seen).containsExactlyInAnyOrder(THE_SUPERADMIN + " /api/panel/notes",
				THE_SUPERADMIN + " /api/roster/" + he + "/notes");
	}

	@Test
	void theTableIsReadInOneFileAndEveryHandlerOfItIsTheSuperadminsAlone() throws IOException {
		try (Stream<Path> sources = Files.walk(Path.of("src", "main", "java"))) {
			assertThat(sources.filter(one -> one.toString().endsWith(".java")).filter(one -> saysTheTable(one))
					.map(one -> one.getFileName().toString()).toList()).containsExactly("CompetitorNotesApi.java");
		}

		List<HandlerMethod> handlers = mappings.getHandlerMethods().values().stream()
				.filter(one -> one.getBeanType() == CompetitorNotesApi.class).toList();

		assertThat(handlers).hasSizeGreaterThanOrEqualTo(6)
				.allMatch(one -> one.hasMethodAnnotation(OnlyTheSuperadmin.class));
	}

	private static boolean saysTheTable(Path source) {
		try {
			return Files.readString(source).contains("competitor_note");
		} catch (IOException unreadable) {
			throw new IllegalStateException(unreadable);
		}
	}

	/** Every address the dispatcher answers a read of, once with each thing it could name put where it has a variable. */
	private Set<String> everyAddressThatIsRead() {
		Set<String> found = new LinkedHashSet<>();

		mappings.getHandlerMethods().keySet().stream()
				.filter(one -> one.getMethodsCondition().getMethods().isEmpty()
						|| one.getMethodsCondition().getMethods().contains(RequestMethod.GET))
				.flatMap(one -> one.getPathPatternsCondition().getPatternValues().stream())
				.filter(pattern -> pattern.startsWith("/api"))
				.forEach(pattern -> {
					for (String named : List.of(String.valueOf(he), String.valueOf(note), THE_NUMBER, "2027", "politika-privatnosti")) {
						found.add(pattern.replaceAll("\\{[^}]*\\}", named));
					}
				});

		return found;
	}

	private MockHttpServletResponse read(String address, String who) throws Exception {
		MockHttpServletRequestBuilder asking = request(HttpMethod.GET, address);

		return http.perform(who.equals(A_VISITOR) ? asking
						: asking.cookie(new Cookie(SessionCookie.NAME, sessions.get(who).secret())))
				.andReturn().getResponse();
	}

	private void account(String email, String role, Long competitor) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id)"
						+ " values ('Probni', 'Nalog', ?, (select id from role where code = ?), ?)")
				.params(email, role, competitor).update();
		sessions.put(email, ASessionOfACase.openFor(db, email, Instant.now()));
	}
}
