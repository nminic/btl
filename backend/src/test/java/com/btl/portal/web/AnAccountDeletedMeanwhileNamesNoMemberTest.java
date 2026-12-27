package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * AN ACCOUNT DELETED BETWEEN ITS SIGN-IN BEING READ AND ITS MEMBER BEING ASKED FOR IS TOLD WHAT AN ACCOUNT THAT NAMES
 * NO MEMBER IS TOLD (review of PR 996, N2: it was a 500, {@code Index 0 out of bounds for length 0}, three times in six
 * hundred rounds of requests beside a deletion).
 *
 * <p>The moment is chosen and not raced: the account goes when {@link MemberOfAccount} is asked, which is after the
 * session was resolved, and the real question is then put to the database. Beside each answer stands the same request
 * from an account that is there and names nobody.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class AnAccountDeletedMeanwhileNamesNoMemberTest {

	private static final String GOING = "nalog-odlazi@primer.rs";

	private static final String NAMES_NOBODY = "nalog-bez-clana@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private Clock clock;

	@MockitoSpyBean
	private MemberOfAccount memberOfAccount;

	private SecretToken going;

	private SecretToken namesNobody;

	private long goingAccount;

	@BeforeEach
	void aMemberWhoIsGoingAndAnAccountThatNamesNobody() {
		long member = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values ('000977', 'Odlazi', 'Bas', 'M', date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, '0011aabbccdd0977', '', false, 'none', 'Otac',"
						+ " 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.query(Long.class).single();

		goingAccount = account(GOING, member);
		account(NAMES_NOBODY, null);
		going = ASessionOfACase.openFor(db, GOING, clock.instant());
		namesNobody = ASessionOfACase.openFor(db, NAMES_NOBODY, clock.instant());

		doAnswer(asked -> {
			if (asked.getArgument(0).equals(goingAccount)) {
				db.sql("delete from account_session where account_id = ?").param(goingAccount).update();
				db.sql("delete from account where id = ?").param(goingAccount).update();
			}

			return asked.callRealMethod();
		}).when(memberOfAccount).competitorId(anyLong());
	}

	private long account(String email, Long member) {
		return db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values ('Probni',"
						+ " 'Probic', ?, (select id from role where code = 'competitor'), ?) returning id")
				.params(email, member).query(Long.class).single();
	}

	private MockHttpServletResponse answered(String method, String path, String body, SecretToken session)
			throws Exception {
		return http.perform(request(HttpMethod.valueOf(method), path).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, session.secret()))
						.contentType(MediaType.APPLICATION_JSON).content(body == null ? "" : body))
				.andReturn().getResponse();
	}

	private int accountsLeft() {
		return db.sql("select count(*) from account where id = ?").param(goingAccount).query(Integer.class).single();
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', nullValues = "-", value = {
			"GET | /api/me/balance | -",
			"GET | /api/inbox | -",
			"GET | /api/me/membership | -",
			"DELETE | /api/results/1 | -",
			"DELETE | /api/me/result-submissions/1 | -",
			"PUT | /api/me/result-submissions/1 | {\"raceId\": 1}",
			"POST | /api/comments | {\"eventId\": 1, \"organisation\": 4, \"value\": 4, \"ambience\": 4, \"body\": \"Lepo\"}"})
	void heIsToldWhatAnAccountThatNamesNobodyIsTold(String method, String path, String body) throws Exception {
		MockHttpServletResponse nobody = answered(method, path, body, namesNobody);
		MockHttpServletResponse gone = answered(method, path, body, going);

		assertThat(accountsLeft()).as("the account was not deleted while the request was being answered").isZero();
		assertThat(gone.getStatus()).isEqualTo(nobody.getStatus()).isEqualTo(404);
		assertThat(gone.getContentAsString()).isEqualTo(nobody.getContentAsString());
	}

	/** „Who am I” has an answer for an account that names nobody, and it is the one he gets: signed in, and no record. */
	@Test
	void whoAmIAnswersHimAsAnAccountThatNamesNobody() throws Exception {
		MockHttpServletResponse gone = http.perform(get("/api/me")
				.cookie(new Cookie(SessionCookie.NAME, going.secret()))).andReturn().getResponse();
		JsonNode he = new ObjectMapper().readTree(gone.getContentAsString());
		JsonNode nobody = new ObjectMapper().readTree(http.perform(get("/api/me")
				.cookie(new Cookie(SessionCookie.NAME, namesNobody.secret()))).andReturn().getResponse()
				.getContentAsString());

		assertThat(accountsLeft()).isZero();
		assertThat(gone.getStatus()).isEqualTo(200);
		assertThat(he.propertyNames()).isEqualTo(nobody.propertyNames());
		he.propertyStream().filter(one -> !one.getKey().equals("account"))
				.forEach(one -> assertThat(one.getValue()).as(one.getKey()).isEqualTo(nobody.get(one.getKey())));
	}
}
