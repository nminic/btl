package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;

/**
 * THE ADMINISTRATION TAKES A PUBLISHED COMMENT DOWN ({@link CommentsByTheLeagueApi}).
 *
 * <p><b>The axes, each with both of its states in the fixture:</b>
 * <ul>
 * <li><b>Which row:</b> the comment asked about is never the first of its event nor the only one: another member's is
 * newer and was written first, so a statement that took "a comment of the event" or "the first one" takes the wrong
 * one.
 * <li><b>Which event:</b> the author has a comment on another event too, written before everything else, so a
 * statement keyed by the author, or by the key alone with the wrong event, is seen.
 * <li><b>Words or marks alone:</b> a rating with text and one of three marks and no text, both published.
 * <li><b>The author:</b> a member with an account, and one who is gone (no {@code competitor_id}, the tombstone V33
 * leaves).
 * <li><b>What waits:</b> the author's newer rating of the same event waits in the queue and stays.
 * <li><b>Who asks:</b> nobody, the author himself (an active member with no right), the superadmin, a moderator of
 * the events and a moderator of another section.
 * </ul>
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class CommentsByTheLeagueApiTest {

	private static final String AUTHOR = "000010";

	private static final String NEWER = "000020";

	private static final String MARKS_ONLY = "000030";

	private static final String AUTHORS_ADDRESS = "autor@primer.rs";

	private static final String THE_SUPERADMIN = "superadmin@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	private int issued;

	private long theEvent;

	private long anotherEvent;

	/** The author's comment on the other event, written before every other row. */
	private long hisOnTheOtherEvent;

	/** Another member's, newer and written before the one asked about. */
	private long theNewerOne;

	/** The one the cases take down. */
	private long his;

	private long marksAlone;

	private long ofAMemberWhoIsGone;

	private long hisWaitingCard;

	@BeforeEach
	void threeMembersTwoEventsAndFiveComments() {
		competitor(AUTHOR, "Mirko", "Mirković");
		competitor(NEWER, "Ana", "Anić");
		competitor(MARKS_ONLY, "Vera", "Verić");

		account(AUTHORS_ADDRESS, "competitor", AUTHOR);
		account(THE_SUPERADMIN, "superadmin", null);

		anotherEvent = event("Drugi događaj", "2027-04-10");
		theEvent = event("Prvi događaj", "2027-05-08");

		hisOnTheOtherEvent = published(AUTHOR, anotherEvent, "2027-04-11T10:00:00Z", "Na drugom događaju");
		theNewerOne = published(NEWER, theEvent, "2027-05-12T10:00:00Z", "Novije");
		his = published(AUTHOR, theEvent, "2027-05-09T10:00:00Z", "Ovaj se briše");
		marksAlone = published(MARKS_ONLY, theEvent, "2027-05-10T10:00:00Z", "");
		ofAMemberWhoIsGone = db.sql("insert into event_comment (event_id, competitor_id, who, published_at,"
						+ " rating_organisation, rating_value, rating_ambience, body)"
						+ " values (?, null, 'Obrisani član', timestamptz '2027-05-11 10:00:00+00', 4, 4, 4, 'Bez autora')"
						+ " returning id")
				.param(theEvent).query(Long.class).single();

		hisWaitingCard = waitingFor(AUTHOR, theEvent, "Nova verzija koja čeka");
	}

	@Test
	void theSuperadminTakesDownTheCommentNamedAndNothingElse() throws Exception {
		long letters = messages();

		assertThat(removed(THE_SUPERADMIN, theEvent, his)).isEqualTo(204);

		assertThat(published()).containsExactlyInAnyOrder(hisOnTheOtherEvent, theNewerOne, marksAlone,
				ofAMemberWhoIsGone);
		/* His newer rating that waits stays in the queue, still waiting (PDL „Događaji faza 3 (komentari)”, (f): „odlazi
		   samo objavljen zapis; članova novija ocena koja čeka ostaje u radnoj listi”). */
		assertThat(db.sql("select state from verification where id = ?").param(hisWaitingCard)
				.query(String.class).single()).isEqualTo("waiting");
		/* And nothing is told to anybody (19.12.2026, „autor ne dobija poruku”). */
		assertThat(messages()).isEqualTo(letters);
	}

	@Test
	void aRatingOfMarksAloneGoesTheSameWay() throws Exception {
		assertThat(removed(THE_SUPERADMIN, theEvent, marksAlone)).isEqualTo(204);

		assertThat(published()).containsExactlyInAnyOrder(hisOnTheOtherEvent, theNewerOne, his, ofAMemberWhoIsGone);
	}

	@Test
	void aCommentWhoseAuthorIsGoneGoesToo() throws Exception {
		assertThat(removed(THE_SUPERADMIN, theEvent, ofAMemberWhoIsGone)).isEqualTo(204);

		assertThat(published()).containsExactlyInAnyOrder(hisOnTheOtherEvent, theNewerOne, his, marksAlone);
	}

	@Test
	void aCommentUnderAnEventThatIsNotItsOwnIsNotThere() throws Exception {
		assertThat(removed(THE_SUPERADMIN, anotherEvent, his)).isEqualTo(404);
		assertThat(removed(THE_SUPERADMIN, theEvent, hisOnTheOtherEvent)).isEqualTo(404);

		assertThat(published()).containsExactlyInAnyOrder(hisOnTheOtherEvent, theNewerOne, his, marksAlone,
				ofAMemberWhoIsGone);
	}

	@Test
	void aCommentAlreadyGoneIsNotThereTheSecondTime() throws Exception {
		assertThat(removed(THE_SUPERADMIN, theEvent, his)).isEqualTo(204);
		assertThat(removed(THE_SUPERADMIN, theEvent, his)).isEqualTo(404);

		assertThat(published()).containsExactlyInAnyOrder(hisOnTheOtherEvent, theNewerOne, marksAlone,
				ofAMemberWhoIsGone);
	}

	/** 401 to nobody and 404 to a member, the author of the very comment included (ADL A8). */
	@Test
	void nobodyButTheAdministrationMay() throws Exception {
		assertThat(removed(null, theEvent, his)).isEqualTo(401);
		assertThat(removed(AUTHORS_ADDRESS, theEvent, his)).isEqualTo(404);

		assertThat(published()).contains(his);
	}

	/** The section of this route is the events and no other (security review of PR 1067, S1). */
	@Test
	void aModeratorOfTheEventsMayAndAModeratorOfTheTeamsMayNot() throws Exception {
		moderator("moderator-timova@primer.rs", "entity:teams");
		moderator("moderator-dogadjaja@primer.rs", "entity:events");

		assertThat(removed("moderator-timova@primer.rs", theEvent, his)).isEqualTo(404);
		assertThat(published()).contains(his);
		assertThat(removed("moderator-dogadjaja@primer.rs", theEvent, his)).isEqualTo(204);
		assertThat(published()).doesNotContain(his);
	}

	private void moderator(String email, String right) {
		account(email, "moderator", null);
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), ?)")
				.params(email, right).update();
	}

	private int removed(String email, long event, long comment) throws Exception {
		MockHttpServletRequestBuilder asked = delete("/api/events/" + event + "/comments/" + comment).with(csrf());

		if (email != null) {
			asked.cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret()));
		}

		return http.perform(asked).andReturn().getResponse().getStatus();
	}

	private List<Long> published() {
		return db.sql("select id from event_comment").query(Long.class).list();
	}

	private long messages() {
		return db.sql("select count(*) from message").query(Long.class).single();
	}

	private void competitor(String number, String first, String last) {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown, father_name,"
						+ " address, shirt_size, health_statement_at)"
						+ " values (?, ?, ?, 'M', date '1990-01-01', (select id from place where rank = 1), 2027,"
						+ " ?, '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-01-01 10:00:00+00')")
				.params(number, first, last, String.format("%016x", ++issued))
				.update();
	}

	private void account(String email, String role, String member) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id)"
						+ " values ('Probni', 'Probic', ?, (select id from role where code = ?),"
						+ " (select id from competitor where member_number = ?))")
				.params(email, role, member).update();

		sessions.put(email, ASessionOfACase.openForAnyDay(db, email));
	}

	/** The date is a literal this file wrote, the shape every event of this suite is seeded in. */
	private long event(String name, String date) {
		return db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link)"
						+ " values (?, ?, date '" + date + "', (select id from place where rank = 1), 'race', false,"
						+ " '', '') returning id")
				.params("dogadjaj-" + String.format("%016x", ++issued), name)
				.query(Long.class)
				.single();
	}

	private long published(String member, long event, String at, String body) {
		return db.sql("insert into event_comment (event_id, competitor_id, who, published_at,"
						+ " rating_organisation, rating_value, rating_ambience, body)"
						+ " select ?, c.id, c.first_name || ' ' || c.last_name, ?::timestamptz, 3, 4, 5, ?"
						+ " from competitor c where c.member_number = ? returning id")
				.params(event, at, body, member)
				.query(Long.class)
				.single();
	}

	/** His rating of the event that waits, queued the way {@link CommentWriteApi} queues one. */
	private long waitingFor(String member, long event, String body) {
		long submission = db.sql("insert into comment_submission (event_id, competitor_id,"
						+ " rating_organisation, rating_value, rating_ambience, body)"
						+ " values (?, (select id from competitor where member_number = ?), 2, 2, 2, ?) returning id")
				.params(event, member, body)
				.query(Long.class).single();

		return db.sql("insert into verification (queue, competitor_id, subject, body, comment_submission_id)"
						+ " select 'comments', c.id, e.name, ?, ? from competitor c, btl_event e"
						+ " where c.member_number = ? and e.id = ? returning id")
				.params(body, submission, member, event)
				.query(Long.class).single();
	}
}
