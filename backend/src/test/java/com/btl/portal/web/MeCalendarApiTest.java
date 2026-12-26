package com.btl.portal.web;

import com.btl.portal.domain.calendar.CalendarSecret;
import com.btl.portal.domain.token.SecretToken;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** Who may set a calendar up, what he is told, and what each of the two writes changes and leaves. */
class MeCalendarApiTest extends ACalendarOfACase {

	@Autowired
	private MemberOfAccount memberOfAccount;

	private static List<MockHttpServletRequestBuilder> theThree() {
		return List.of(get("/api/me/calendar"), choosing("{\"contents\":\"mine\"}"), post("/api/me/calendar/address"));
	}

	private Map<String, Object> rowOf(String member) {
		return db.sql("select contents, salt, token_hash, contents_since, changed_at from calendar_address"
				+ " where competitor_id = ?").param(idOf(member)).query().singleRow();
	}

	private long calendars() {
		return db.sql("select count(*) from calendar_address").query(Long.class).single();
	}

	// ---------------------------------------------------------------------------------- who may

	@Test
	void aVisitorIsToldToSignIn() throws Exception {
		for (MockHttpServletRequestBuilder one : theThree()) {
			assertThat(http.perform(one.with(csrf())).andReturn().getResponse().getStatus()).isEqualTo(401);
		}
	}

	/** The administration included: the calendar is a member's, and this moderator is none. */
	@ParameterizedTest
	@ValueSource(strings = {NEVER_PAID, A_GUEST, A_MODERATOR})
	void whoeverWasNeverAMemberIsToldThereIsNothingHere(String email) throws Exception {
		long before = calendars();

		for (MockHttpServletRequestBuilder one : theThree()) {
			assertThat(as(email, one).getStatus()).isEqualTo(404);
		}

		assertThat(calendars()).isEqualTo(before);
	}

	/** He is told that he has none and nothing besides, though others have theirs, and may not make one. */
	@Test
	void aMemberWhoseFeeHasLapsedAndHasNoneIsToldThatAloneAndMayNotMakeOne() throws Exception {
		addressOf(THE_OTHER, "whole");
		addressOf(THE_ASKER, "mine");

		MockHttpServletResponse told = hisCalendar(THE_LAPSED);

		assertThat(told.getStatus()).isEqualTo(200);
		assertThat(told.getContentAsString())
				.isEqualTo("{\"active\":false,\"contents\":null,\"address\":null,\"canMakeAnAddress\":false}");
		assertThat(chooses(THE_LAPSED, "mine").getStatus()).isEqualTo(404);
		assertThat(asksForANewAddress(THE_LAPSED).getStatus()).isEqualTo(404);
		assertThat(calendars()).isEqualTo(2);
	}

	/** He is told that he has one, so the screen can say why it is empty, and is shown no address and changes nothing. */
	@Test
	void aMemberWhoseFeeHasLapsedSeesThatHeHasOneAndMayNotTouchIt() throws Exception {
		addressOf(THE_ASKER, "whole");
		db.sql("delete from membership where competitor_id = ?").param(idOf(ASKER)).update();
		Map<String, Object> before = rowOf(ASKER);

		assertThat(hisCalendar(THE_ASKER).getContentAsString())
				.isEqualTo("{\"active\":false,\"contents\":\"whole\",\"address\":null,\"canMakeAnAddress\":false}");
		assertThat(chooses(THE_ASKER, "mine").getStatus()).isEqualTo(404);
		assertThat(asksForANewAddress(THE_ASKER).getStatus()).isEqualTo(404);
		assertThat(rowOf(ASKER)).isEqualTo(before);
	}

	// ---------------------------------------------------------------------------- what he is told and changes

	@Test
	void askingForItMakesNothing() throws Exception {
		addressOf(THE_OTHER, "whole");

		assertThat(hisCalendar(THE_ASKER).getContentAsString())
				.isEqualTo("{\"active\":true,\"contents\":null,\"address\":null,\"canMakeAnAddress\":true}");
		assertThat(calendars()).isOne();
		assertThat(asksForANewAddress(THE_ASKER).getStatus()).as("there is none to replace").isEqualTo(404);
		assertThat(calendars()).isOne();
	}

	@Test
	void theFirstChoiceMakesAnAddressOfHisOwnAndKeepsOnlyItsHash() throws Exception {
		String anothers = addressOf(THE_OTHER, "mine");
		MockHttpServletResponse answered = chooses(THE_ASKER, "mine");
		String address = addressIn(answered);

		assertThat(address).matches(PORTAL + "/api/my-calendar/[A-Za-z0-9_-]{43}\\.ics").isNotEqualTo(anothers);
		assertThat(hisCalendar(THE_ASKER).getContentAsString()).isEqualTo(answered.getContentAsString())
				.isEqualTo("{\"active\":true,\"contents\":\"mine\",\"address\":\"" + address + "\",\"canMakeAnAddress\":true}");

		String secret = address.replaceAll("^.*/", "");

		assertThat(rowOf(ASKER)).containsEntry("token_hash", SecretToken.hashOf(secret));
		assertThat(rowOf(ASKER).toString()).as("a copy of the database opens no calendar")
				.doesNotContain(secret.replace(".ics", ""));
	}

	@Test
	void anotherChoiceKeepsTheAddressAndMovesBothMoments() throws Exception {
		String anothers = addressOf(THE_OTHER, "mine");
		String address = addressOf(THE_ASKER, "mine");
		Map<String, Object> before = rowOf(ASKER);
		Map<String, Object> ofTheOther = rowOf(SOMEBODY_ELSE);

		assertThat(addressOf(THE_ASKER, "mine")).isEqualTo(address);
		assertThat(rowOf(ASKER)).as("the choice that stood").isEqualTo(before);

		assertThat(addressOf(THE_ASKER, "whole")).isEqualTo(address).isNotEqualTo(anothers);
		assertThat(rowOf(ASKER)).containsEntry("contents", "whole").containsEntry("token_hash", before.get("token_hash"));
		assertThat((java.sql.Timestamp) rowOf(ASKER).get("changed_at"))
				.isAfterOrEqualTo(java.sql.Timestamp.from(((java.sql.Timestamp) before.get("changed_at")).toInstant()
						.plusSeconds(1)));
		assertThat((java.sql.Timestamp) rowOf(ASKER).get("contents_since"))
				.isAfter((java.sql.Timestamp) before.get("contents_since"));
		assertThat(rowOf(SOMEBODY_ELSE)).isEqualTo(ofTheOther);
	}

	@ParameterizedTest
	@ValueSource(strings = {"", "{}", "{\"contents\":null}", "{\"contents\":\"\"}", "{\"contents\":\"MINE\"}",
			"{\"contents\":\"some\"}", "null"})
	void aChoiceThatIsNoneIsNotCompleteAndChangesNothing(String body) throws Exception {
		addressOf(THE_ASKER, "whole");
		Map<String, Object> before = rowOf(ASKER);
		MockHttpServletResponse refused = as(THE_ASKER, choosing(body));

		assertThat(refused.getStatus()).isEqualTo(400);
		assertThat(rowOf(ASKER)).isEqualTo(before);

		if (!body.isEmpty()) {
			assertThat(refused.getContentAsString())
					.isEqualTo("{\"reason\":\"theFormIsNotComplete\",\"missing\":[\"contents\"]}");
		}
	}

	@Test
	void aNewAddressEndsTheOldOneAndLeavesTheChoice() throws Exception {
		String anothers = addressOf(THE_OTHER, "mine");
		String old = addressOf(THE_ASKER, "whole");
		Map<String, Object> before = rowOf(ASKER);

		String fresh = addressIn(asksForANewAddress(THE_ASKER));

		assertThat(fresh).isNotEqualTo(old);
		assertThat(reads(old).getStatus()).isEqualTo(404);
		assertThat(reads(fresh).getStatus()).isEqualTo(200);
		assertThat(reads(anothers).getStatus()).isEqualTo(200);
		assertThat(rowOf(ASKER)).containsEntry("contents", "whole")
				.containsEntry("contents_since", before.get("contents_since"))
				.containsEntry("changed_at", before.get("changed_at"));
		assertThat(addressIn(hisCalendar(THE_ASKER))).isEqualTo(fresh);
	}

	/** The secret of the server changed since: the address he has goes on working and cannot be shown, only replaced. */
	@Test
	void anAddressMadeUnderAnotherSecretWorksAndIsNotShown() throws Exception {
		String salt = SecretToken.fresh().secret();
		String made = new CalendarSecret("the-secret-this-server-had-before-it").addressOf(salt).orElseThrow();

		db.sql("insert into calendar_address (competitor_id, contents, salt, token_hash) values (?, 'mine', ?, ?)")
				.params(idOf(ASKER), salt, SecretToken.hashOf(made)).update();

		assertThat(eventsAt(PORTAL + "/api/my-calendar/" + made)).containsOnlyKeys(hisEvent);
		assertThat(hisCalendar(THE_ASKER).getContentAsString())
				.isEqualTo("{\"active\":true,\"contents\":\"mine\",\"address\":null,\"canMakeAnAddress\":true}");
		assertThat(eventsAt(addressIn(asksForANewAddress(THE_ASKER)))).containsOnlyKeys(hisEvent);
	}

	/** Deleted between the question who he is and the write: nothing here, and no row and no broken key. */
	@Test
	void aMemberDeletedMeanwhileIsToldThereIsNothingHere() throws Exception {
		ActiveMemberOrAdministration stillThere = mock();
		when(stillThere.activeMember(any())).thenReturn(Optional.of(Long.MAX_VALUE));
		MeCalendarApi api = new MeCalendarApi(db, stillThere, memberOfAccount, new CalendarSecret("x".repeat(32)),
				PORTAL);
		WhatWasSent<MeCalendarApi.Chosen> sent = mock();
		when(sent.read()).thenReturn(new MeCalendarApi.Chosen("mine"));

		assertThatThrownBy(() -> api.choose(null, sent)).isInstanceOfSatisfying(ResponseStatusException.class,
				refused -> assertThat(refused.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
		assertThat(calendars()).isZero();
	}

	/** {@code hasLapsed} answers yes for him, and a member who is gone is told nothing of a calendar. */
	@Test
	void aLapsedMemberDeletedMeanwhileIsToldThereIsNothingHere() throws Exception {
		ActiveMemberOrAdministration goneMeanwhile = mock();
		when(goneMeanwhile.activeMember(any())).thenReturn(Optional.empty());
		when(goneMeanwhile.hasLapsed(any())).thenReturn(true);
		MemberOfAccount his = mock();
		when(his.competitorId(1)).thenReturn(Long.MAX_VALUE, (Long) null);
		MeCalendarApi api = new MeCalendarApi(db, goneMeanwhile, his, new CalendarSecret("x".repeat(32)), PORTAL);

		for (String gone : List.of("the member", "and what the account named")) {
			assertThatThrownBy(() -> api.his(new WhoIsAsking.Member(1, "competitor", 0))).as(gone)
					.isInstanceOfSatisfying(ResponseStatusException.class,
							refused -> assertThat(refused.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
		}
	}
}
